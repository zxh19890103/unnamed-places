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
- Service running (default expected base URL: `http://localhost:4050`)

## Install

From `app/lancangriver/client`:

```bash
npm install
```

## Run (Dev)

From `app/lancangriver/client`:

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

## Test

```bash
npm test
```

## PhotoView page organization

`src/photoview-in-3d/App.tsx` composes the page and coordinates the photo modal
and export. `usePhotoJourney.ts` manages journey and photo selection.
The `viewer/` folder contains the 3D viewer and the `usePhotoViewer.ts` hook,
which owns viewer setup, photo event subscriptions, and cleanup.
Without an explicit `initialChip`, the terrain view starts on the forested slopes
near Baihualing in Yunnan's Gaoligong Mountains at `25.3000, 98.7900`.
This does not select a photo chip.
The initial camera starts 4,500 scene meters from the origin at a 26-degree
elevation angle. These startup settings are separate from the unchanged
3,800-meter / 45-degree defaults used by **Reset camera**.
`INITIAL_CAMERA_AUTO_ROTATE` in `viewer/_cameraSettings.ts` enables orbit rotation
for the initial scene, unless reduced motion is preferred.
`INITIAL_CAMERA_AUTO_ROTATE_SPEED` sets its speed to `0.3`, 15% of Three.js's
default speed of `2`. Resetting the camera
or loading another terrain location turns it off; ordinary views and photo
journeys retain their existing non-rotating behavior.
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
Animated 3D Photo Journey playback lives in the isolated `photo-tour/` folder;
it is separate from the original-photo modal's `photo-journey/` map panel.

## Solar color tuning

Open `/solar-color-tuning` while the client dev server is running to preview
terrain and clouds at different solar elevations. Select a keyframe tab and
edit its colors to update the preview; reset any color to its source value
using the button beside it. Copy the complete JSON array to
replace `SOLAR_COLOR_KEYFRAMES` in
[`_solar.ts`](./src/photoview-in-3d/environment/_solar.ts). Edits stay in the
preview until copied into code; they are not saved or synchronized with an
open PhotoView page.

## Animated 3D Photo Journey

Select a photo chip in PhotoView, then use **Start Photo Journey** in the left
toolbar. At least two photos with valid coordinates and timezone-qualified capture
timestamps are required. Stops run in ascending capture time, with photo ID as
the tie-breaker. Missing/invalid coordinates or capture times exclude a photo;
the controls report these counts. Local capture time is displayed when available,
otherwise the browser's local time is used.

**Start All Photos Journey** plays eligible photos from all Photo timeline
geographic chips in global capture-time order, starting at the selected photo
or the earliest eligible photo when none is selected. An ineligible selected
photo must be changed before starting. Playback stops at the latest photo rather
than wrapping, and locations may be revisited. Single-photo chips participate.
When the location changes, the panel shows a loading message while playback waits
for the destination markers and the photo's terrain and satellite tile. The camera
gently lifts from the old scene, which stays visible during loading, then dissolves
into the new scene as the camera approaches the photo. The transition takes about
five seconds at 1x, plus any additional loading time. Reduced-motion preferences
skip the lift and dissolve. Pausing or exiting cancels
the pending continuation; a loading failure or timeout pauses with an error,
and Resume retries. A location is re-centered if a photo lies beyond its current
terrain window. The timeline and navigation controls span all eligible
photos; marker highlights are visible only in the loaded location.

Eligible photos in capture-time order form a visit whenever consecutive photos
belong to the same location; a return after another location forms a new visit,
even when it returns to the same place. Each visit uses the arithmetic average
of its photos' coordinates.

For cross-location timeline seeks, the location map starts at the visit associated
with the terrain currently installed in the viewer and ends at the selected
photo's visit. Both endpoints use their respective visit averages, even if terrain
was recentered on one photo. If A is loaded while A-to-B is previewed,
seeking C replaces it with A-to-C; after B is installed, seeking C shows B-to-C.
Superseded seeks cannot reopen an obsolete destination or replace the latest
preview. Seeking between visits in the same loaded location needs no
cross-location map but refreshes the address after arrival.
The map's geodesic direction arrow has a small 4 CSS-pixel painted-edge gap
between its shaft and arrowhead, without moving the tip or changing preview timing.
Very short routes omit the head until there is room for the shaft and gap.
An upright label at the full arrow's midpoint shows the geographic surface
distance between the visit-average endpoints in `km`, not road
distance or the distance between individual photos. The label appears only after
the arrow's six-second growth ends, gets a two-active-second distance phase, then
stays visible throughout the six-second overview and fades out with the map.
Its value stays constant when the map refits. Positive distances below 0.1 km show
`<0.1 km`; coincident endpoints show `0 km`.

The camera lifts, travels, and settles into a consistent oblique view of each
marker. At 1x, a flight takes up to 1.8 seconds and the photo holds for 3 seconds.
Consecutive photos at the same camera stop change the preview without another
flight. Reduced-motion preferences skip camera animation.

Elapsed labels start after arrival and after the destination photo is shown
(or reported unavailable), then type in and remain fully visible for two
seconds before the journey continues. A photo that has not loaded after ten
seconds is reported unavailable so playback can continue. Reduced motion shows
the complete label immediately. For
labels of four or more days, months, or years, the destination photo's local
calendar date replaces the duration; existing `Next day`, `Next month`, and
`Next year` labels retain priority.

On arrival, the journey looks up an approximate place address using the average
coordinates of the current visit's eligible photos. Results are cached per visit,
not per location. The existing reverse-geocoding service
sends those coordinates to its configured external provider. The address loads
and animates independently of playback, then remains in the lower-right area;
reduced motion skips typing and movement. A failed or empty lookup displays
`Address unavailable`, and a later revisit retries it.

The journey panel provides progress, Previous/Next, Pause/Resume, Restart,
an index-based timeline, 0.5x/1x/2x speeds, and a visited-marker toggle.
Manual navigation pauses autoplay; Resume explicitly restarts it.
Minimizing the panel keeps progress above compact **Pause / Resume / Replay**
and **Restore Photo Journey panel** controls. Pause or resume playback, including
after a drag or zoom interruption, without expanding the panel or revealing the
surrounding controls. Replay restarts from the same starting stop as the expanded
panel, preserving journey settings. Pausing a location-map preview retains its
endpoints, opacity, and remaining phase time. The map fades in over about 250 ms,
grows the arrow for six active seconds, displays its distance label for two active
seconds, holds the completed overview with the label for six active seconds,
then fades out over about 250 ms before the existing terrain transition starts.
These durations do not scale with playback speed. Reduced motion skips the fades
and shows the complete arrow immediately, but preserves the six/two/six-second
informational phases. Pausing freezes map phases and fades; Resume continues their
remaining time. The map stays mounted until its normal fade-out completes.
The expanded panel includes a YouTube background-music player for the video or
playlist saved in Photo Settings. A journey captures its source on opening:
settings changes apply only after exiting and starting another journey, without
reloading the 3D page. Restart Journey and Replay keep the current source.
Playlists start from the beginning and advance independently of photos; the app
does not add shuffle or looping. Music follows
journey autoplay: Pause, camera interruptions, manual seeking, completion, and
blocking dialogs/exports pause it; Resume continues the same track position.
Minimizing the panel hides the music tool without restarting or stopping playback.
Exiting removes the player and stops its audio. If the browser blocks sound,
restore the panel and press Play in the YouTube player while the journey is playing.
Player or network failures are shown in the panel without stopping the journey.
Arrived markers are marked visited when highlighting is enabled.
The next chronological marker has a larger sky-blue accent, and the following
marker has a smaller amber accent. These highlights remain visible when visited
highlighting is off and update with playback or manual navigation. Photos at the
same coordinates retain their positions, so their markers may overlap.

During autoplay, a large clock display at the top center shows the active photo's
capture time, for example **Mon 1/3 4:41 PM**, with a clock icon and white text on a
78%-opaque black background. It uses the photo's
local capture date/time when available, otherwise the browser's local time.
The display updates with each photo and hides when paused, finished, or exited,
and while a modal or export blocks the journey.

Every current-photo change also shows a capture-time gap at the viewport center
for four wall-clock seconds when the new photo is at least one hour later,
or a positive gap matches a following-calendar-unit rule below.
It compares the actual previous and new current photos, including timeline jumps
and same-location changes, without waiting for image loading. The existing
first-person current photo still changes on arrival. Backward changes, equal
timestamps, and ordinary gaps under one hour show no label. Every photo becomes
the next comparison's previous photo, even if its label is suppressed or the
journey is blocked; short gaps never accumulate across several photos.
Starting, restarting, or replaying establishes a fresh previous-photo reference
without labeling the first photo.

The label is a dedicated four-second presentation stage: camera position and
orientation stay fixed, and automatic navigation and observation wait until its
original wall-clock deadline. Normal flight, observation, and first-person
orientation continue afterward, rather than consuming the label's four seconds.
Oblique navigation waits before its flight; first-person playback holds its
arrived pose before observation and departure. Photos without a label keep their
existing timing. This is not a playback pause: autoplay stays enabled, the Pause
action remains available, and background music continues. Manual navigation
remains available and supersedes the pending stage. Genuine Pause does not extend
label expiry, and expiry cannot resume a genuinely paused journey.

For a positive gap, calendar rules take precedence: an immediately following
capture-clock year shows `Next year`, otherwise an immediately following calendar
month shows `Next month`, otherwise an immediately following calendar date shows
`Next day`. They apply regardless of elapsed gap size. December 31 to January 1
shows `Next year`; January 10 to February 20 shows `Next month`; January 2026 to
December 2027 shows `Next year`. Calendar dates follow the capture clock's
photo-local metadata when available, otherwise browser-local time.

Other qualifying gaps show only the largest completed duration unit:
`n years later`, `n months later`, `n days later`, or `n hours later`, with
correct singular/plural wording and `Math.floor`. No minutes or smaller-unit
remainders appear: 75 minutes is `1 hour later`, 3 days 2 hours is `3 days later`,
and 2 years 3 months is `2 years later`. Completed duration years/months use
UTC anniversaries, preserving the source time of day and clamping to month-end;
days mean 24 elapsed hours. January 31 to March 30 or March 31, 2026 at the same
UTC time gives `1 month later` or `2 months later`, respectively.

The gap label fades in and out within its four-second lifetime
(without animation when reduced motion is enabled). It does not avoid overlaps
or refit the map. It remains eligible while
paused, minimized, folded, or showing a location map. Pause, completion, and speed
changes do not extend its four-second lifetime; another photo change replaces
or clears it immediately. Exiting or a blocking modal/export clears it without
replaying it on return.

While a journey is open, the Photo timeline is hidden and other left-side actions
are disabled, including while paused or completed. Journey controls remain usable.
Exiting restores the timeline's previous expanded/minimized state and action availability.

The current photo appears as a non-interactive HTML image at the top right,
without cropping or adding a photo mesh to the scene. The **Photo size** controls
offer **sm / md / lg** widths of **420 / 600 / 960 pixels** (default **md**),
with a 4:3 frame constrained by the viewport.
It updates at the start of navigation in oblique mode. In first-person mode,
the current photo and clock remain until arrival at the next stop.
It stays visible while paused or completed.
Each new photo shows a loading placeholder, then fades in; failures show
"Photo unavailable" rather than retaining the previous image. The original endpoint
is used because cached thumbnails are only 128 pixels. The controls retain the
filename/time without a duplicate thumbnail. On narrow screens, the photo shrinks
and the controls sit below it. Exiting or a blocking modal/export hides the overlay.

**First person view**, below **Highlight visited markers**, is off by default.
Its **Camera height** presets are **180 / 360 / 900 / 1500 metres**, defaulting to
360 metres above the photo/available terrain. The 180-metre preset offers a closer
view without changing imagery settings or the existing 300-metre LOD distance floor.
Height controls are disabled outside
first-person mode. Changing height smoothly adjusts the current stop without
changing the photo, visited state, or autoplay. Height and photo-size preferences
survive exit/restart for the selected chip. The camera sits behind the current
photo anchor by 65% of the selected height (234 metres at 360 metres), opposite
the incoming travel heading when positioning the camera. Terrain clearance is sampled at
the offset camera position; no extra height is added for framing. Current-marker
visibility is best-effort, with field of view and imagery quality settings unchanged.
First-person autoplay follows an observe-orient-travel loop: look at the current
marker for 2 seconds, turn in place toward the next marker, look ahead for
0.7 seconds, then travel. Timings scale with playback speed. Turns below 3 degrees
are skipped. Travel retains the departure direction until the final descent,
which smoothly blends into looking at the arrival marker. No overlay avoidance
is applied. Downward tilt remains capped at 60 degrees; terrain or overlays
can still obscure a marker. For another chip, the departure uses its geographic
direction before the existing lift-and-dissolve transition.
Stops less than 20 metres from
the last distinct photo anchor keep that camera position, while each photo is
still shown. Height changes rescale the rear offset without changing that anchor.
Nearby stops skip departure orientation and miniature flights, and only adjust
the observation direction when needed. Every photo still gets its observation
time. The final photo is observed without another departure turn.
Switching the checkbox adjusts the current stop without changing its index,
visited state, or autoplay setting; unchecking restores the oblique view.

**Use photo-time sunlight**, below **First person view**, is off by default.
When enabled, SunCalc calculates the actual sun direction from the current
photo's full capture timestamp and GPS, including the capture date and timezone.
Lighting, sky colors, and fog follow that position, including twilight/night.
Terrain has a slightly cool minimum illumination multiplier (0.35, 0.35, 0.38)
for readability even at night; this is not physically dark night lighting.
It preserves imagery contrast and does not brighten the sky or change the sun.
Where natural illumination exceeds the minimum, it remains unchanged.
The sun updates when navigating photos, even while paused. Unchecking the option,
exiting the journey, or externally changing/closing the chip restores `DEFAULT_DAYTIME`
(`13:00`) and the existing approximate default lighting. This does not change
the separate Explore/globe sky's `localTime` setting.

Dragging or zooming, other camera actions, opening the original-photo modal,
exporting, or hiding the browser tab pauses playback. Selecting a photo while
the journey is open navigates to its stop in paused mode when eligible.
Externally changing/closing the chip or replacing the photo source ends the journey
and clears journey marker highlighting. Escape or the close button restores the
starting camera for a single-chip journey; an all-photos journey exits in the
most recently loaded location. Space toggles playback and arrow keys navigate;
shortcuts do not override form controls or modal dialogs.

## Background music settings

Photo Settings also has an independent **Background music** section. Paste an
11-character YouTube video ID or an HTTPS YouTube video/playlist URL, then choose
**Save music**. Watch, youtu.be, Shorts, and embed video links are supported on
youtube.com (including www, m, and music) and youtu.be. A link with `list=` selects
the playlist from its beginning, even if it also names a video; timestamps,
playlist indices, and tracking parameters are discarded.

**Cancel** restores the latest saved music source. **Restore default** stages the
original video; choose **Save music** to commit it. The original video is also used
when no preference exists. Empty or unsupported input is rejected rather than
disabling music. Saving validates syntax only; YouTube can still reject private,
unavailable, or non-embeddable content.

Music preferences persist separately from folders, within the same browser
origin/profile or Electron profile. Saving music does not save folder drafts,
rescan folders, or reload photos. Storage failures are shown explicitly; restore
and save the default to recover corrupt preferences.

## Photo folders

Open `/photo-settings`, the portal's **Photo Settings** entry, or **Photo Settings**
in the photo timeline. Add folders, then **Apply** to save; **Cancel** discards the
draft. Removing a folder never deletes its files. The rescan icon reloads saved
folders without changing the selection.

Browser mode lists directories on the local service machine and hides folders
whose names start with a dot. Use a folder's checkbox to add or remove it from
the draft without leaving the list. Click the name of an unchecked folder to
browse its visible subfolders. The root shortcuts are for navigation only.
Choose **Done** when finished making changes.
Electron uses a native multi-folder dialog. Both modes use the service to scan
selected folders and their subfolders, skipping symlinks. Overlapping selections
deduplicate photos by canonical file path. Unreadable folders and metadata
warnings remain visible without discarding valid photos from other folders.

Preferences persist in local storage, separately for each browser origin/profile
and Electron profile. On first use only, `VITE_PHOTOS_ROOT` is imported as the
initial comma-separated selection. Saved selections, including an empty list,
override that environment variable thereafter. New UI selections support commas
in directory names. Open photo views reload when settings change; stale photo
selections and original-photo modal snapshots are cleared on source replacement.

Keep the local service running on port `4050`, including for Electron development.
Directory browsing starts at the service user's home folder. Additional browser
locations and trusted origins are configured on the service; see its README.
On macOS, `EPERM`/permission errors for Documents, Desktop or other protected
locations require Files and Folders access for the application launching Node
(for example VS Code or Terminal) in System Settings > Privacy & Security.
Folder selection does not bypass OS permissions.

Electron's native **Menu** provides Home, Photos, Jobs, Create Jobs, Settings, and
About as separate entries. The production build includes these pages with relative
assets for packaged Electron.
The standalone `/about` page introduces the app, its features, and its technology.
Browser uploads, remote-machine photo selection and automatic filesystem watching
are not supported.

## Original photo viewer

In the 3D photo view, clicking a timeline thumbnail selects its photo-location
marker without loading the original when photos are hidden. When a photo is
shown or loading, a thumbnail click switches to that photo instead; clicking
the same photo keeps it shown or loading without restarting. Clicking a marker selects it and shows its
original photo. The left-side Photo visibility button shows or hides the
selected marker's photo, and is disabled when no marker is selected. Showing
the photo renders a horizontal, north-up card centered at its GPS location.
The image preserves its aspect ratio. Its base dimensions use a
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
Selecting a different timeline thumbnail replaces the displayed or loading photo
while preserving the photo visibility mode. Clicking another marker replaces the card; clicking the same
marker keeps its displayed card without refocusing. Clicking the photo or its border keeps it visible;
photo-location markers render over terrain, but the displayed card covers them.
Covered markers do not intercept photo clicks; markers outside the card or
visible through its transparent rounded corners remain clickable.
Markers retain their capture-time center color. Hover adds a mint ring and
1.15x scale; selection adds a jade ring and 1.30x scale, taking priority over
hover. Selection is highlighted immediately, including while its photo loads.
Hover uses a pointer cursor and is available only while the camera is stable.
Camera movement closes transient previews and clears hover highlighting, including
during orbiting, panning, zooming, residual damping, and animated camera navigation.
After 200 ms without camera movement and with no active control gesture, the current
mouse position is checked automatically; no additional pointer movement is needed.
Leaving the canvas clears the retained pointer. Covered markers do not hover.
Motion suppression does not clear an explicitly selected photo or its displayed
original, and does not disable click/touch selection. Active Photo Journey and
export restrictions still take precedence.
Hovering a 3D photo-location marker also shows its complete thumbnail in an
image-only preview with rounded corners, at most 240 by 180 pixels. The preview
stays inside the viewport and does not intercept clicks. Hover never loads the
original photo; clicking the marker still does. Touch remains click-only.
Overlapping 3D markers form screen-space groups using their normal size, so hover
and selection enlargement cannot change which photos belong together. Hover
previews appear immediately and have a 300 ms dismissal grace period. A group
preview shows at most the first 12 photos in capture-time/photo-ID order, with up to four
columns based on the photo count and viewport width. Its width fits 100 px cells
and their gaps; narrow screens reduce the column count and, if needed, cell size.
Each rounded, square thumbnail uses `object-fit: cover`, with its filename and
capture date/time overlaid at the bottom in white on 76%-opaque black. Long text is truncated, with the full
filename and date/time available on hover and in the button's accessible label.
The grid scrolls within the popup's 320 px maximum height. Both hover and
touch-pinned group popups retain the full photo count. When more than 12 photos
belong to a group, a notice outside the scrolling grid gives the exact remaining
count and advises zooming in to explore them. Omitted photos are not rendered or
requested as popup thumbnails. There is no pagination or Show more action; zooming
and reopening uses the newly formed group, still capped at 12 photos.
Single and grouped previews show a loading indicator while each thumbnail loads,
then fade it in over 200 ms. Reduced motion disables the fade and spinner animation.
Failed thumbnails display an explicit error instead of leaving a loading indicator.
The grouped hover preview is interactive and stays open while the pointer is
over the marker group or the preview, so thumbnails can be chosen directly.
A transparent hover bridge keeps it open while crossing the gap to the preview.
Mouse clicks on a marker group or its hover bridge do not open or pin a chooser
and leave any existing hover preview unchanged. Selecting a thumbnail loads its
original. Touch taps on a group remain an exception and open a pinned chooser.
Outside click, Escape, closing the touch chooser, or changing location dismisses
it. Camera movement alone preserves a touch-pinned chooser and its photo choices;
it remains a screen-space chooser rather than tracking the moving markers.
Clicking another visible marker replaces the card. Clicking elsewhere on the 3D canvas,
including empty sky or a transparent rounded corner, hides the card without
moving the camera or clearing the marker selection. Dragging and clicking other
UI controls do not hide it. Closing or changing the selected location clears the
selection and removes the card. Hiding invalidates pending image loads, so a
late-loading photo cannot reappear. Image-loading errors are displayed on the
page and leave the marker selected for retry. The card waits for terrain
elevation data before becoming visible.
A ground photo fades and scales from 90% to its full size over 250 ms when
shown, and reverses the effect when hidden. The full-size footprint determines
terrain clearance throughout. Closing a location removes its photo immediately.
Reduced-motion preferences make camera and photo transitions instant.
A non-blocking "Loading photo..." indicator appears at the top center until
the selected card is first visible, including terrain preparation. It clears on
failure, dismissal, or location changes. Superseded image loads cannot clear
the indicator for a newer selection.

The left-side PhotoView toolbar provides icon buttons for the current location,
showing or hiding and focusing the displayed photo, original photos, PNG export, the photo map, and
creating OSM jobs. Hover or focus an available button to see its label.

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

In `/photoview-in-3d`, photo marker centers follow a rainbow from local sunrise
to sunset, calculated from each photo's capture date and coordinates. The EXIF
timezone offset is used when present; otherwise the timezone is estimated from
the location. Slate blue marks photos outside daylight, while gray marks missing
or invalid data and dates without sunrise or sunset, including polar day/night.
Timezone estimates assume the camera clock matched the photo location; daylight
saving transitions can make some local times ambiguous or nonexistent.

On `/photoview-in-3d`, **View Original Photo** browses the selected chip's photos
or, when no chip is selected, all loaded `records` from the existing geotagged-photo
source. It does not fetch additional records or scan ungeotagged images. The
button's count and tooltip reflect the collection; it is disabled until that
collection has photos. An empty selected chip never falls back to all records.

Opening snapshots the collection so later chip or source changes do not replace
the modal's photos. Chip mode keeps its existing initial photo; all-records mode
starts at the earliest valid capture time, or the first record if every time is
unavailable. Opening, browsing, and closing the modal do not change the 3D scene's
selection or position. Closing releases the snapshot.

The filmstrip calendar automatically switches between days, Monday-start weeks,
months, quarters, and years according to its available width. Multi-year slices
are used for very long ranges. Slices target at least 72px (unless the whole ruler
is narrower), and resizing recomputes the scale. Complete local-calendar periods
keep edge slices readable; the density bar, selected-photo marker, and visible
range outline share these boundaries. Empty periods remain visible with dashed
lines. Hovering a populated period shows its exact dates and photo count;
clicking scrolls to its first photo without changing selection.

## Photo modal map

Open the original photo viewer and use the globe button in
the header to toggle the left map panel. The EXIF panel on the right can remain
open independently. On narrow screens, scroll the content horizontally to reach
both panels without squeezing the photo.

The map shows the modal collection's photo locations as compact coral dots
with white inner and dark outer rings. Hovering or keyboard-focusing a dot reveals a Camera Buddy:
a jade SVG camera with a lens-eye, smile, and coral photo-number badge.
The selected photo stays visible as a camera with a gold outline and one brief
shutter wink. Hover tilt and the wink respect reduced-motion preferences.
Native buttons support Enter and Space; their labels include the filename and
photo index. Individual Camera Buddies are 1.4 times their original size
(61.6px square); group count circles are 33px square and dots are unchanged.
Icon sizes stay fixed when zooming.
Every photo also keeps a non-interactive hollow Leaflet ring at its exact
coordinates beneath the interactive markers, regardless of collection size.
Rings are white with dark edging; the selected ring grows and turns gold. They
remain visible when cameras are grouped or spread, do not respond to hover or
clicks, and are not keyboard focusable.
Selectable individual photos use solid coral dots; spread photos use bright
amber (`#f59e0b`) dots and camera-body fills. Both dot styles retain
solid white borders and dark edging (14px overall). Spread photos keep dashed
coral connector lines to their true locations, identifying their temporary
displacement without changing the circle size or border style. Hover/focus still
reveals a Camera Buddy for either selectable dot. The panel includes a short
legend explaining these three roles.

Nearby photos, including the selected photo, are grouped by connected screen-space neighbors within
24px, recomputed after zooming or resizing. Each group shows its photo count
centered in a rose circle, distinct from an individual Camera Buddy's coral
sequence badge. Clicking it zooms to its members, capped at zoom 16 (or the map's
lower maximum); when no further automatic zoom is available, groups of up to
8 photos fan out for individual
selection. Larger groups never spread: clicking them zooms in by at least one
level when possible, even if fitting the bounds would not increase zoom.
At the zoom limit they remain grouped, and a status message directs users to
select photos from the filmstrip. The message clears on zooming, collapsing,
choosing **Fit all**, or selecting a photo; resizing alone does not dismiss it.
The photo map itself is capped at zoom 19, including manual gestures and
programmatic zoom. The selected Camera Buddy remains visible alongside its group,
while the count includes every member, so a two-photo overlap always remains
accessible. Spread photos keep their offsets when selection changes. An expanded
group retains its circular count control at the fan-out origin; clicking
it collapses the spread. Keyboard activation preserves focus on the next group
control or spread photo.
A group too close to the selected camera is offset with a leader line so both
remain clickable; the line identifies the group's original center.
Camera bodies fade by elapsed capture time in either direction relative to
the selected photo: `1 − 0.75 × tanh(abs(elapsedMinutes) / 15)`, approaching a
minimum opacity of 0.25. Selected/equal-time photos and unavailable times stay at
1.0. Cream outlines and number badges remain fully readable; dots do not fade.
Spread cameras are always fully opaque, and collapse restores time-based fading.
Spread cameras have white outlines (gold when selected) and keep dashed coral
connector lines to their true locations. The permanent high-contrast location targets
remain in place while spread; only the connector lines disappear on collapse.
The selected photo retains its stronger gold outline when spread.
Fan-out distances and selected-camera/group clearance scale with the larger
camera silhouettes.
Drag the map to reach a large spread group; zooming, clicking the map background,
or choosing **Fit all** collapses it.
Thumbnail and arrow navigation also highlight the selected marker. **Fit all**
restores the full group view; ordinary selection preserves zoom and pans only
when necessary.

Leaflet renders styled OSM GeoJSON (highways, waterways, water polygons, and
places) on a white background, with no raster basemap by default. Journey uses
the same light vector palette. **Tiles**, beside **Fit all**, toggles
OpenTopoMap raster tiles beneath the overlays without changing zoom,
position, or selection. These align with the OSM vectors and WGS84 photo locations
without a GCJ-02 offset. The map shows OpenStreetMap and OpenTopoMap attribution; failed tiles
show a warning and can be retried by toggling off and on.
Tiles use `https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png`, with native zoom up
to 17. Higher zooms enlarge the last available tiles; retina loading accounts for
Leaflet's one-level tile URL offset. This is an interactive basemap, not a
bulk-download or offline-cache feature. OpenTopoMap is licensed under
[CC BY-SA](https://creativecommons.org/licenses/by-sa/3.0/).
The toggle starts off each time the map panel opens.
Other Leaflet basemaps use OpenStreetMap standard tiles (native zoom 19), subject
to the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
**Vectors**, beside **Tiles**, independently toggles all OSM vector geometry and
place/road/water labels. It starts on whenever Map or Journey opens and persists
during photo navigation. Turning it off removes vector layers and labels, cancels
pending vector requests, and hides vector status messages. Successfully fetched
data stays cached within the open panel; re-enabling restores cached categories
and requests only missing ones. Photo markers, Journey sequence links, raster
tiles, map position, zoom, and selection are unaffected. Both panels use this
behavior through `photo-map/usePhotoMapLayers.ts`.
Tiles and Vectors use the shared compact `ToggleSwitch`: jade tracks with a
right-hand pale thumb when on, muted stone tracks with a left-hand thumb when off.
Clicking the label or track toggles the layer. Both have shared tooltips,
`role="switch"`/`aria-checked`, keyboard activation, and visible focus outlines.
The thumb transition respects reduced motion. Fit controls remain ordinary action
buttons; layer defaults, selection, and map positioning are unchanged.
Place labels vary in size and weight by type:
cities are largest, followed by towns, suburbs, villages, and smaller localities.
Their existing zoom-based visibility keeps minor places out of wider views.
Named roads and waterways are labeled halfway along their longest line; water
polygons use the largest polygon's centroid, with an interior-point fallback for
concave shapes and holes. Labels prefer Chinese names, then the default name.
Road names use subdued text and water names use blue text with a dark halo.
Minor names appear only when zoomed in; overlapping labels are suppressed,
prioritizing photo dots/cameras or Journey thumbnail cards and then place names.
Requests use the parent viewer's loaded chip
bbox, not the current map viewport. Without a selected chip, no bounds are passed:
Map and Journey still show photo locations and optional raster tiles, but do not
request OSM vectors or reuse stale scene bounds. Both report unavailable vector
bounds when Vectors is enabled. Panning and zooming do not load additional
vector coverage or start ingestion. When enabled, OpenTopoMap background tiles follow the
visible map independently of that bbox. Empty results mean no loaded features were returned,
not necessarily that the area has no OSM coverage. Failed layers show errors and
can be retried without disabling photo selection. Photos with invalid coordinates
remain available in the filmstrip.

## Photo journey panel

On `/photoview-in-3d`, the **Open journey** button beside **Open map** opens a
left panel that combines time and place. Map and Journey are mutually
exclusive; clicking the active button closes that mode, while the other button
switches modes. EXIF, the main photo, and the filmstrip remain independent.
Journey components live in `src/photoview-in-3d/photo-journey/`;
both map modes reuse OSM requests, styling, labels, and retry handling from
`photo-map/usePhotoMapLayers.ts`.

The north-up spatial scene shows the selected moment and up to two moments on
each side against muted OSM geography. Dashed daylight-colored links mean
**photo sequence, not a recorded route**; distances and bearings are straight-line
relationships, not inferred walking/riding tracks. The current moment is larger
(80 x 60px), with a gold outer ring and gold sequence badge. Map and stack-popup
thumbnails use saturation relative to the selected photo's actual capture time:
earlier photos range from 0.7 down toward 0.35; later photos range from 1.3 up
toward 1.65. A smooth 15-minute curve increases the effect as elapsed time grows.
The selected photo, equal timestamps, and unavailable times stay at 1.0.
The images also blur symmetrically with elapsed time in either direction, using
`2 × tanh(abs(elapsedMinutes) / 15)` pixels: about 0.6px at 5 minutes,
1.5px at 15 minutes, and approaching a 2px cap. The selected photo, equal
timestamps, and unavailable times remain sharp. Blur combines with saturation
on images only, clipped inside rounded image frames; captions, badges, borders,
and focus outlines remain sharp. Brightness is unchanged, and hover does not
reset either effect.
Every thumbnail has its
full-journey moment number at top-left (jade for unselected moments). Stacks also
show a separate dark **x n** count badge at top-right; single photos omit it.
Both badges have dark outlines for contrast. The map fills the panel beneath its
header; there are no bottom selected/previous/next moment cards. Captions directly
under thumbnails show only the current photo's local clock time (`HH:mm`, without
a date), or signed elapsed
time (`−12 min` / `+8 min`) and distance relative to the current photo. Compass
words are omitted because direction is visible on the north-up map. Full
capture dates/times remain in tooltips and the selected thumbnail's accessible
label. Distances
are straight-line; very close photos show **Same place**, and missing metadata
is explicitly reported. Sequence breaks are noted on neighboring captions.

Overlapping thumbnail/caption cards are offset with white dashed curved connectors
and dots marking their true locations. The selected thumbnail remains at its
actual position; layout recomputes on pan, zoom, resize, and font loading. When
the viewport cannot fit all cards, panning can reach displaced cards. Chronological
links always follow true locations, not display offsets.
Links have a 5px daylight-colored stroke
with dark and white casings for contrast over both light tiles and dark backgrounds,
including nighttime colors. All three strokes use matching dashes.
Links break at capture-date
changes, gaps over six hours, missing locations, and unknown capture times.
Only the already loaded chip bbox is requested; panning does not expand coverage.
Unavailable, empty, loading, and failed OSM data are reported; failed layers can
be retried without disabling photo selection.

The modal sorts a copy of its photo collection by capture time ascending for
filmstrip, arrows, and map numbering; the input collection and initial selected
photo are preserved. Equal timestamps keep their input order; missing/invalid
times appear last. Modal display times retain browser-local interpretation of
timezone-less timestamps, matching the tooltip and timeline.
Journey independently requires an explicit timezone to establish chronology;
untimed/invalid/timezone-less photos appear last with no sequence links. Capture
times display in the browser's locale and timezone.
Consecutive same-place photos within 15m of the first photo and 30 minutes between
shots form a stack (without crossing capture dates). A later revisit is a separate
moment. Clicking **x n** opens a map popup with selectable stack thumbnails;
the badge is a separate keyboard-accessible button, not nested in the photo button.
Escape closes the popup without closing the modal. Map and popup thumbnails select the
main photo; filmstrip/arrow navigation updates the Journey selection in return.
Photos without coordinates remain available in the filmstrip with a map warning.

The first view fits nearby moments; subsequent selections center the selected
photo's location, even when it was already visible, preserving zoom and orientation.
Rapid navigation interrupts the previous pan so the latest selection is centered.
Photos without valid coordinates leave the map position unchanged.
**Fit nearby** reframes the current context.
**Tiles**, beside **Fit nearby**, toggles OpenTopoMap raster tiles beneath the
OSM vectors and journey moments without changing selection, zoom, or position.
It starts off whenever Journey opens and remains enabled during photo navigation.
Loading and tile failures appear in the map status area; toggle off and on to retry.
**Vectors**, beside **Tiles**, independently adds/removes OSM vectors and labels
with the same default-on behavior and request/cache handling as Photo map.
Journey thumbnails, sequence links, and photo navigation remain active when off.
The layer uses the same OpenTopoMap tile URL, zoom limits, and attribution as
Photo map. Raster coverage follows the viewport,
independently of the loaded vector bbox. Both modes share the tile-layer lifecycle
in `photo-map/usePhotoMapTiles.ts`.
Reduced-motion preferences disable selection panning animation. Repeated-location
moments are separated with connectors rather than obscuring one another.
On narrow screens the modal's existing horizontal scroll keeps both the panel
and main photo reachable.

## Photo filmstrip timeline

The thumbnail background represents estimated natural daylight from SunCalc solar
elevation at each photo's capture time and coordinates: deep navy at night,
violet/peach mornings, pale gold to bright cream near noon, and amber/coral evenings.
Closer color stops near the horizon emphasize dawn/dusk changes. Solar azimuth
smoothly blends morning and evening palettes, distinguishing equal elevations
without an abrupt color switch at noon.
Each photo contributes a low-opacity, daylight-colored glow behind its thumbnail:
a rounded source with a zero-offset box shadow, 52px blur, and 12px spread.
Neighboring glows overlap instead of using a flat linear gradient. They scroll
with the strip; thumbnails keep equal spacing and are not tinted. The exposed
band below them makes the glow visible. Background-only sources extend two items
beyond each side of the mounted thumbnail range so scrolling does not pop glows
in or out; the existing 12-thumbnail mounting limit is unchanged.
Only the background fades into the surrounding stone color:
12px vertically and 32px horizontally, with fixed side fades at the scroll viewport.
Thumbnails and focus outlines remain crisp and interactive.
This estimates daylight, not weather or photographic exposure.

Capture times must include `Z` or an explicit UTC offset. Missing, invalid, or
timezone-less times and invalid coordinates produce a neutral glow;
thumbnail tooltips explain the reason. No browser-local
timezone is guessed. Date changes (using the dates encoded in capture timestamps)
or time gaps over six hours separate glow groups. Shadows are clipped at these
boundaries and around unavailable metadata rather than mixing unrelated captures
or inventing unseen day/night cycles. Photo order and selection are unchanged.

Hovering or keyboard-focusing a thumbnail opens the shared tooltip above it,
showing the wrapped filename, capture time formatted in the browser's locale and
local timezone, and daylight description. Missing or invalid capture times show
"Time unavailable". The tooltip is portaled outside the scrolling strip to avoid
clipping; native browser title tooltips are not used.

The photo modal displays a timeline below its thumbnail strip. A calendar ruler
directly beneath the density bar replaces static start/middle/end labels. Thin
horizontal day lines, small boundary ticks, and centered compact dates span the
bar proportionally to elapsed time between browser-local midnights, clipped at
the first and last capture times. Local 23/25-hour DST days retain their actual
duration. There are no filled buttons, fixed-width pills, gaps, or independent
horizontal scrolling. Empty days have faint, dashed noninteractive ruler lines,
aligned vertically with the solid populated-day lines; boundary ticks stay solid.
Single-day and zero-duration ranges fill the ruler width.

Clicking or keyboard-activating a day smoothly scrolls its earliest photo to the
filmstrip's left edge without selecting it or changing the main photo, Journey,
or gold caret. The end of the strip clamps to available scroll space; reduced
motion uses an immediate jump. Populated segments are visually unstyled buttons
for keyboard access; hover and focus brighten their lines and labels to jade.
Full dates and photo counts appear in the shared tooltip; narrow segments truncate
labels without a minimum width that would distort their temporal proportions.
Visible days are highlighted in jade, while a
gold dot marks the selected photo's day independently. Unknown/invalid times
have no dated button and remain available at the end of the strip.

The density
bar spans all valid capture times in the modal collection; its white outlined window covers
the earliest and latest times of thumbnails currently visible, including partially
visible thumbnails but excluding virtualization overscan. Scroll, resize, and
selection-driven scrolling update the highlighted span in the sorted modal list.

A gold downward caret above the bar marks the selected photo's capture time.
Photo selection moves the caret; scrolling alone does not. Its exact time appears
in the Selected label. Missing or invalid selected times hide the caret and show
"Time unavailable"; a zero-duration capture range centers the caret.

The bar's jade brightness shows photo density in 64 equal-duration buckets over
the full capture range. Dark buckets are empty, and brighter buckets contain more
photos, using logarithmic scaling relative to the busiest bucket. Brightness
blends smoothly between bucket centers instead of changing in solid blocks. Density stays
fixed while scrolling, and the transparent outline leaves it visible. Photos with
identical timestamps form a single bright peak at the center when the time range
has zero duration.

The visible range shows exact capture times, and ticks include dates for multi-day
chips. Times use the browser's local timezone. Missing/invalid times are excluded
and reported; identical timestamps use a minimum-width indicator. The timeline
bar itself does not support clicking or dragging; calendar-ruler segments navigate
the strip.

## Photo view print export

On `/photoview-in-3d`, choose **Export A2 PNG** to download a 7016 x 4961 pixel
landscape image (A2 at 300 DPI). The export waits up to 60 seconds for terrain,
imagery, and vector loading, then renders in GPU-sized tiles with progress and
cancellation. Animation, controls, and terrain LOD are frozen during capture.
Failed/missing terrain or satellite imagery prevents export rather than saving placeholders.

The paper aspect ratio preserves the camera's vertical field of view and adjusts
horizontal framing. Scene labels are included; HTML panels and maps are not.
The final image is assembled in browser memory, so close other tabs if allocation
or encoding fails. This is not an unlimited-size/offline stitching workflow.

Print the downloaded PNG on A2 landscape paper (594 x 420 mm). Set that physical
size in your print application rather than relying on browser PNG DPI metadata;
disable automatic fit/cropping when exact dimensions matter.

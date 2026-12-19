# Photo modal journey panel

This is the original-photo modal's map-based journey panel, not
[animated 3D Photo Journey playback](./journey-playback.md).

On `/photoview-in-3d`, the **Open journey** button beside **Open map** opens a
left panel that combines time and place. Map and Journey are mutually
exclusive; clicking the active button closes that mode, while the other button
switches modes. EXIF, the main photo, and the filmstrip remain independent.
Journey components live in `src/photoview-in-3d/photo-journey/`;
both map modes reuse OSM requests, styling, labels, and retry handling from
`photo-map/usePhotoMapLayers.ts`.

## Moments and sequence links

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

## Chronology and stacks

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

## Framing and map layers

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

[Photo modal map](./photo-map.md) | [Filmstrip timeline](./filmstrip-timeline.md) |
[Client README](../../README.md)

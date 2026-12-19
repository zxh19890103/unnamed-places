# Photo modal map

Open the original photo viewer and use the globe button in
the header to toggle the left map panel. The EXIF panel on the right can remain
open independently. On narrow screens, scroll the content horizontally to reach
both panels without squeezing the photo.

## Photo markers and grouping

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

## Raster tiles and vector layers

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

[Original-photo modal](./photo-modal.md) | [Modal journey panel](./modal-journey.md) |
[Client README](../../README.md)

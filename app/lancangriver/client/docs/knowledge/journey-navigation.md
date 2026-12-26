# Photo Journey cross-location navigation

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

The route fits the full map with fixed padding, without avoiding panels or
labels. Attribution uses Leaflet's default bottom-right placement and styling.
Only map-container resizing triggers size updates and refitting; overlays do
not trigger layout adjustments.
The location map (z-index 41) covers the photo overlay (40), while the
journey panel, clock/address card, weather explanation and world-loading
status remain above it (45). Modal/export overlays stay higher (50).
Leaflet's internal layers are isolated within the map's stacking context.

## Direction and distance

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

## Preview timing

Pausing a location-map preview retains its
endpoints, opacity, and remaining phase time. The map fades in over about 250 ms,
grows the arrow for six active seconds, displays its distance label for two active
seconds, holds the completed overview with the label for six active seconds,
then fades out over about 250 ms before the existing terrain transition starts.
These durations do not scale with playback speed. Reduced motion skips the fades
and shows the complete arrow immediately, but preserves the six/two/six-second
informational phases. Pausing freezes map phases and fades; Resume continues their
remaining time. The map stays mounted until its normal fade-out completes.

[Journey playback](./journey-playback.md) | [Client README](../../README.md)

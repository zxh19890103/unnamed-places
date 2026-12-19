# Photo filmstrip and capture timeline

## Calendar scale

The filmstrip calendar automatically switches between days, Monday-start weeks,
months, quarters, and years according to its available width. Multi-year slices
are used for very long ranges. Slices target at least 72px (unless the whole ruler
is narrower), and resizing recomputes the scale. Complete local-calendar periods
keep edge slices readable; the density bar, selected-photo marker, and visible
range outline share these boundaries. Empty periods remain visible with dashed
lines. Hovering a populated period shows its exact dates and photo count;
clicking scrolls to its first photo without changing selection.

## Daylight backgrounds and tooltips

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

## Calendar ruler navigation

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

## Density, visible range, and selected time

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

[Original-photo modal](./photo-modal.md) | [Client README](../../README.md)

# 3D photo marker hover and group previews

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

## Single and grouped thumbnails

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

## Pointer and touch interaction

The grouped hover preview is interactive and stays open while the pointer is
over the marker group or the preview, so thumbnails can be chosen directly.
A transparent hover bridge keeps it open while crossing the gap to the preview.
Mouse clicks on a marker group or its hover bridge do not open or pin a chooser
and leave any existing hover preview unchanged. Selecting a thumbnail loads its
original. Touch taps on a group remain an exception and open a pinned chooser.
Outside click, Escape, closing the touch chooser, or changing location dismisses
it. Camera movement alone preserves a touch-pinned chooser and its photo choices;
it remains a screen-space chooser rather than tracking the moving markers.

[Scene photos and controls](./scene-photos.md) | [Client README](../../README.md)

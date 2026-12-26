# Photo Journey labels and photo preview

## Arrival labels and addresses

Elapsed labels start after arrival and after the destination photo is shown
(or reported unavailable), then type in and remain fully visible for two
seconds before the journey continues. A photo that has not loaded after ten
seconds is reported unavailable so playback can continue. Reduced motion shows
the complete label immediately. Video startup uses a 30-second inactivity
timeout and a five-minute overall limit; if the original stalls, the preview
tries preparing a compatible version. For
labels of four or more days, months, or years, the destination photo's local
calendar date replaces the duration; existing `Next day`, `Next month`, and
`Next year` labels retain priority.

On arrival, the journey looks up an approximate place address using the average
coordinates of the current visit's eligible photos. Results are cached per visit,
not per location. The existing reverse-geocoding service
sends those coordinates to its configured external provider. The address loads
and animates independently of playback, then remains in a compact top-left card;
reduced motion skips typing and movement. A failed or empty lookup displays
`Address unavailable`, and a later revisit retries it.

## Capture clock and gap labels

The centered elapsed/gap label uses a cinematic intertitle: a translucent ivory
card with a small `TIME PASSES` caption, a delicate divider and jade accent,
and larger dark-slate text in the default font. Its final text reserves space throughout typing
so the card stays the same size. Styling does not change wording, playback timing,
reduced-motion behavior, or layer order.

During autoplay, the same top-left card shows the active photo's capture time,
for example **Mon 1/3/2027 4:41 PM**, below the location and address with a clock
icon and subtle divider. The card uses a light translucent background,
dark-slate text and border, and the default font. Without an address location,
it shows only the clock; without autoplay, it shows only the address.
It uses the photo's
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

## Current photo preview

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

[Journey playback](./journey-playback.md) | [Client README](../../README.md)

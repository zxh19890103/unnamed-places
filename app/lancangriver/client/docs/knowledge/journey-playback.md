# Animated 3D Photo Journey playback

Select a photo/media chip in PhotoView, then use **Start Photo Journey** in the left
toolbar. At least two photos or geotagged MP4 items with valid coordinates and
timezone-qualified capture timestamps are required. Stops run in ascending capture
time, with media ID as the tie-breaker. Missing/invalid coordinates or capture
times exclude an item; the controls report these counts. Local capture time is
displayed when available, otherwise the browser's local time is used.

**Start All Photos Journey** plays eligible media from all Photo timeline
geographic chips in global capture-time order, starting at the selected photo
or the earliest eligible item when none is selected. An ineligible selected
item must be changed before starting. Playback stops at the latest item rather
than wrapping, and locations may be revisited. Single-item chips participate.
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

The camera lifts, travels, and settles into a consistent oblique view of each
marker. At 1x, a flight takes up to 1.8 seconds and each photo holds for 3 seconds.
Consecutive items at the same camera stop change the preview without another
flight. Reduced-motion preferences skip camera animation.

Geotagged MP4 videos are timeline items and journey stops, ordered with photos by
capture time. A video stop plays in the journey preview with sound and advances
when the clip ends; if autoplay is blocked, press **Play video with sound**.
Pausing the journey pauses the clip, and Next/Previous or Exit stops it. A video
load or playback error pauses the journey with an error so you can skip that stop.
If the browser cannot decode an MP4, or its initial load stalls, the preview
prepares a cached H.264 version and displays a preparation message. Preparation
can take longer than ordinary streaming; leaving the stop cancels pending work.
The photo journey preview is the playback surface; outside a journey, selecting
a video shows it on a 3D scene card. MP4 thumbnails use a cached frame at one
second into the clip.

## Controls and interruptions

Starting or restarting either journey shows a centered **Photo Journey** opening
card before camera travel or the photo preview. It uses the elapsed label's ivory,
dark-slate and jade styling, with the remaining eligible media's capture-date range
and media/location counts. It holds for six seconds after a brief entrance fade,
independent of playback speed; reduced motion removes the fade, not the hold.
While the opening is visible, a full-screen, lightly tinted blur sits above the
scene and other positioned panels/labels. The opening title and **Skip** stay
sharp above the blur, with the usable journey controls above the title and
modal/export overlays still highest. The backdrop does not intercept clicks.
Normal panel layering returns when the opening closes.
**Skip** is available immediately.
Pause, manual navigation, a blocking modal/export, or leaving the tab dismisses
the opening; Resume continues without replaying it. Exit clears it, and stale
opening callbacks cannot advance a later run.

The journey panel provides progress, Previous/Next, Pause/Resume, Restart,
an index-based timeline, 0.5x/1x/2x speeds, and a visited-marker toggle.
Manual navigation pauses autoplay; Resume explicitly restarts it.
Minimizing the panel keeps progress above compact **Pause / Resume / Replay**
and **Restore Photo Journey panel** controls. Pause or resume playback, including
after a drag or zoom interruption, without expanding the panel or revealing the
surrounding controls. Replay restarts from the same starting stop as the expanded
panel, preserving journey settings.

While a journey is open, the Photo timeline is hidden and other left-side actions
are disabled, including while paused or completed. Journey controls remain usable.
Exiting restores the timeline's previous expanded/minimized state and action availability.

Dragging or zooming, other camera actions, opening the original-photo modal,
exporting, or hiding the browser tab pauses playback. Selecting a photo while
the journey is open navigates to its stop in paused mode when eligible.
Externally changing/closing the chip or replacing the photo source ends the journey
and clears journey marker highlighting. Escape or the close button restores the
starting camera for a single-chip journey; an all-photos journey exits in the
most recently loaded location. Space toggles playback and arrow keys navigate;
shortcuts do not override form controls or modal dialogs.

## Marker highlighting

Arrived markers are marked visited when highlighting is enabled.
The next chronological marker has a larger sky-blue accent, and the following
marker has a smaller amber accent. These highlights remain visible when visited
highlighting is off and update with playback or manual navigation. Photos at the
same coordinates retain their positions, so their markers may overlap.

## Related guides

- [Cross-location navigation](./journey-navigation.md)
- [Journey labels and photo preview](./journey-presentation.md)
- [First-person camera and sunlight](./journey-camera.md)
- [Background music](./background-music.md)
- [Client README](../../README.md)

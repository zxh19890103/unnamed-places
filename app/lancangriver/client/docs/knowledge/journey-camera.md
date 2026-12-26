# Photo Journey first-person camera and sunlight

## First-person view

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

## Photo-time sunlight

**Use photo-time sunlight**, below **First person view**, is off by default.
When enabled, SunCalc calculates the actual sun direction from the current
photo's full capture timestamp and GPS, including the capture date and timezone.
Lighting, sky colors, and fog follow that position, including twilight/night.
Terrain has a slightly cool minimum illumination multiplier (0.35, 0.35, 0.38)
for readability even at night; this is not physically dark night lighting.
It preserves imagery contrast and does not brighten the sky or change the sun.
Where natural illumination exceeds the minimum, it remains unchanged.
The sun updates when navigating photos, even while paused. Unchecking the option,
exiting the journey, or externally changing/closing the chip restores current-time
sunlight if the left-side sun button is enabled; otherwise it restores the
approximate `DEFAULT_DAYTIME` lighting (`13:40`). This does not change the
separate Explore/globe sky's `localTime` setting.

## Photo-time weather

**Use photo-time weather**, directly below the sunlight checkbox, is off by
default and independent of the main current-weather toggle, sunlight and
playback. Checking it uses the active photo's coordinates and capture time.
Unchecking it or ending the journey restores current scene weather if the
main toggle is on, otherwise the selected manual Sunny/Rainny mode.
The main weather button remains disabled during journeys and retains its
setting. The photo-time checkbox retains its preference across journeys,
like photo-time sunlight, but only affects active journeys.
See [Scene weather](./scene-weather.md) for limitations.

[Journey playback](./journey-playback.md) | [Client README](../../README.md)

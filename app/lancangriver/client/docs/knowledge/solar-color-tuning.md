# Solar color tuning

Open `/solar-color-tuning` while the client dev server is running to preview
terrain and clouds at different solar elevations. Select a keyframe tab and
edit its colors to update the preview; reset any color to its source value
using the button beside it. Copy the complete JSON array to
replace `SOLAR_COLOR_KEYFRAMES` in
[`_solar.ts`](../../src/photoview-in-3d/environment/_solar.ts). Edits stay in the
preview until copied into code; they are not saved or synchronized with an
open PhotoView page.

[Back to client README](../../README.md)

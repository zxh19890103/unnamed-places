# Scene weather

PhotoView offers manual **Sunny** and **Rainny** modes in the Layers menu,
plus a non-interactive **Auto** indicator.
Layers groups weather, Clouds and Haze under **Atmosphere**, with roads,
waterways, Natural water and Places under **Map features**. Auto appears as a
status badge, not a selectable weather option.
The compact controls use dark-slate selection and switch accents.
Weather, Roads and Waterways use visible radio buttons with item labels.
Sunny is the default. Rainny uses a procedural grey cloud blanket, muted sky,
reduced sun glow and diffuse, dimmer terrain lighting. Weather does not change
the selected time of day; the Clouds switch hides the cloud layer independently
of the weather's lighting. The selection remains active across location changes
while the page is open. All appearances are artistic approximations.

The overcast cloud layer lives in
[`overcastClouds.ts`](../../src/photoview-in-3d/environment/overcastClouds.ts).
It drifts slowly unless reduced motion is enabled and is rendered inside the sky
dome behind terrain, rather than at a measured cloud altitude.

## Automatic weather

The left-side weather button controls current weather at the scene location
only. Every off-to-on transition requests fresh current conditions, bypassing
the current-weather cache. Turning it off restores the selected manual
Sunny/Rainny mode, which is retained while current weather is enabled.
Current weather also updates when the scene location changes.

The journey panel's **Use photo-time weather** checkbox, below
**Use photo-time sunlight**, is an independent setting, off by default.
During an active journey it overrides the base weather using the active photo's
coordinates and explicitly zoned capture time. Unchecking it or ending the
journey restores current weather if the main toggle is on, otherwise the
selected manual mode. The checkbox retains its selection across journeys,
but has no effect outside an active journey. The main button retains its own
setting and remains disabled during journeys, like the main sunlight button.
Neither weather control changes sunlight or playback.

Sunny and Rainny are disabled in Layers while either automatic source is
active; Auto is a status indicator, never interactive. In Auto, the
browser sends the scene coordinates or rounded photo coordinates and capture
day to Open-Meteo. The provider also receives the browser's network request.

Open-Meteo's model-based rain, drizzle, rain shower and thunderstorm codes
(51, 53, 55–57, 61, 63, 65–67, 80–82, 95, 96, 99) use the fixed dark Rainny
appearance, regardless of cloud cover. Other supported codes use Clear / Cloudy,
including 100% cover and code 3. Fog codes 45 and 48 use stronger haze as an
approximation, not a reconstruction of actual fog or visibility. Snow has no
dedicated effect and its status notes that it is not rendered. Falling rain,
lightning and snow are not rendered.
The status shows the data time, attribution, loading and errors. If weather is
unavailable, the previous scene appearance stays in place and the error is
shown; toggling automatic weather off and back on retries outside a journey.

### Tuning sunny clouds

[`sceneWeatherConfig.ts`](../../src/photoview-in-3d/environment/sceneWeatherConfig.ts)
declares the Clear / Cloudy appearance curve. In Auto mode, target sky-dome
coverage, cloud greying and terrain dimming interpolate linearly between these
points:

| API coverage | Target `coverage` | Cloud grey | Terrain dim |
| --- | --- | --- | --- |
| 0% | 0% | 0 | 0 |
| 10% | 10% | 0.04 | 0.02 |
| 30% | 30% | 0.10 | 0.06 |
| 50% | 50% | 0.18 | 0.10 |
| 70% | 70% | 0.26 | 0.15 |
| 85% | 85% | 0.34 | 0.20 |
| 100% | 100% | 0.42 | 0.25 |

Keep API coverage points strictly increasing and both percentage fields within
0–100; greying and dimming must be between 0 and 1. Values outside the curve
use the nearest endpoint. The placement algorithm samples the upper hemisphere
by solid angle from a fixed point at the terrain center at DEM-median height,
below the cloud centers. It favors less-covered equal-solid-angle sky regions
when placing seeded atlas sprites, without forcing unreachable near-horizon
directions onto a ring. Nearby sprites are kept smaller within the existing
size range so they do not dominate the view. Placement continues until their
combined texture-alpha mask approaches the mapped target, or a bounded
attempt/sprite limit is reached. The weather status reports the estimate and
target while clouds are visible. A small sky radius, sprite transparency or the
placement limit can prevent reaching the target, especially near 100%. The
measurement ignores terrain occlusion, and different camera positions and
viewing directions produce different visible coverage. There is no separate
clear/cloudy sky layer.

For Sunny and Clear / Cloudy sprites, the minimum cloud-bottom altitude is the
greater of 1,500 m ASL and the DEM median elevation plus 800 m. Sprites retain
their original proportions, with no separate upper-altitude or thickness
constraint. Their centers account for sprite size so the bottom stays above
that minimum at any camera angle. Clearance is relative to the median, not the
highest terrain point. The separate dark Rainny layer does not use this
altitude rule. If the terrain median cannot be loaded, sprites are not placed
using a guessed altitude; the failure is logged and shown in Auto weather status.

The terrain grid is unchanged; the sky radius is at least 60 km and the
existing atlas sprites extend beyond the loaded terrain. Sprites are batched
by atlas cell, so overlapping transparent clouds are not individually sorted.
At very high coverage the bounded placement may fall short of its target.
The lower sky dome has a continuous atmospheric gradient that darkens gently
toward its bottom, rather than revealing the black background beyond terrain.
This base fill follows sunlight and the overcast appearance and remains
visible with Haze off; it adds neither distant terrain nor another cloud layer.

The same configuration defines the sky radius, cloud fog scale, and haze
density and sky strength for clear, overcast and fog conditions. Haze softens
the terrain edge and uses the sunlight-dependent sky color; distant sprites
use a lower fog density to remain visible. Manual Sunny uses clear haze and
manual Rainny uses overcast haze. Auto selects stronger fog haze from
weather codes 45 and 48; no visibility measurement is requested.
The **Haze** switch in Layers is on by default. Turning it off disables
distance fog for terrain and clouds and the added sky-horizon haze tint,
without changing clouds, weather or sunlight. It remains available in Auto;
turning it back on restores the current conditions' haze. The choice persists
across location changes while the page is open.

The lighting adjustment applies to terrain, not all scene objects; cloud
shadows are not projected. Manual Sunny uses seeded sprite placement, manual
Rainny retains the dark appearance, and the Clouds switch hides clouds without
changing lighting.

Historical requests group photos into coordinates rounded to 0.1 degrees and
UTC capture days. Each response contains hourly data; PhotoView uses the hour
at or immediately before capture, in UTC. Results and in-flight requests are
reused in the session; recent results and current conditions expire after ten
minutes. Only one request is active at a time, and superseded requests are
cancelled. Capture times without a timezone, future dates, dates before 1940,
and missing or unsupported provider data are reported as unavailable. The
forecast API supplies the most recent five days and the historical API supplies
older dates; coverage and reanalysis delays can still cause gaps.

The free Open-Meteo service is for non-commercial use and requires attribution;
see its [terms](https://open-meteo.com/en/terms) before deployment. Model
estimates can differ significantly from conditions at a specific mountain
location or photo. Do not rely on them as observations.

## Other weather APIs

Information checked on 25 December 2026; verify current pricing and terms before
integrating.

| Service | Free access | Useful data | Documentation |
| --- | --- | --- | --- |
| Open-Meteo | No API key; non-commercial use only, under 10,000 calls/day, 5,000/hour and 600/minute. Attribution is required under CC BY 4.0. | Current model-based conditions, forecasts, cloud cover, precipitation, wind and historical weather. | [Forecast API](https://open-meteo.com/en/docs), [historical API](https://open-meteo.com/en/docs/historical-weather-api), [terms](https://open-meteo.com/en/terms) |
| WeatherAPI | API key required; 100,000 calls/month on the free plan, including commercial apps. | Current weather, a three-day forecast and the past day of history on the free plan. | [API documentation](https://www.weatherapi.com/docs/), [pricing](https://www.weatherapi.com/pricing) |
| OpenWeather One Call 3.0 | API key and a separate subscription required; 1,000 calls/day are free, with additional calls billed. | Current weather, hourly and daily forecasts, and historical endpoints. | [One Call 3.0](https://openweathermap.org/api/one-call-3), [pricing](https://openweathermap.org/price) |

OpenWeather recommends its [newer One Call API](https://openweathermap.org/api/one-call-4)
for new integrations; check its current pricing separately.

## Considerations for PhotoView

- Compare provider coverage, licensing and free limits before production use.
- Current conditions and forecasts do not reconstruct weather at a photo's
  capture time. Historical coverage, resolution and permitted use vary.
- Model data are estimates, especially in complex mountain terrain. Weather
  conditions at a photo location may differ from the nearest model grid cell.

[Back to client README](../../README.md)

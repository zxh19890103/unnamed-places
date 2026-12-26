import { useEffect, useId, useState } from 'react';
import { SewingPinIcon } from '@radix-ui/react-icons';
import { Popover, ToggleSwitch, Tooltip } from '@/_components';
import { ExploreLocations } from '../ExploreLocations';
import type { ExploreLocation } from '../_exploreLocations';
import type { WeatherMode } from '../environment/useSceneWeather';
import type {
  LineVectorLayerMode,
  LineVectorLayerName,
  PhotoviewViewer,
  SceneWeather,
  VectorLayerName,
} from '../viewer/_viewer';

type Props = {
  hidden?: boolean;
  viewer: PhotoviewViewer | null;
  controlsMode: 'orbit' | 'map';
  onControlsModeChange: (mode: 'orbit' | 'map') => void;
  weather: WeatherMode;
  onWeatherChange: (mode: SceneWeather) => void;
  exploreHidden: boolean;
  exploreLocation: ExploreLocation | null;
  onExploreSelect: (location: ExploreLocation) => void;
};

function ResetCameraSvg() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3" />
      <path d="M17.5 4.5A7.5 7.5 0 0 0 12 2M17.5 2v2.5H15" />
    </svg>
  );
}

function OrbitSvg() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3.5" />
      <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-30 12 12)" />
      <circle cx="19" cy="7" r="1.5" />
    </svg>
  );
}

function MapViewSvg() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
      <path d="M9 3v15M15 6v15" />
      <path d="M5.5 13c1.5-2 2.5-2 4 0s2.5 2 4 0 2.5-2 4-0.5" />
      <circle cx="5.5" cy="13" r="1" />
      <circle cx="17.5" cy="12.5" r="1" />
    </svg>
  );
}

function AutoRotationSvg() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="2" />
      <path d="M8 5a8 8 0 0 1 11 5l1 2M20 8v4h-4" />
      <path d="M16 19a8 8 0 0 1-11-5l-1-2M4 16v-4h4" />
    </svg>
  );
}

function LayersSvg() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 3h12v14H7zM4 7v14h12" />
      <path d="M10 7h6M10 10h6M10 13h3M7 17h9" />
    </svg>
  );
}

export function MapControlsBar({
  viewer,
  controlsMode,
  onControlsModeChange,
  weather,
  onWeatherChange,
  exploreHidden,
  exploreLocation,
  onExploreSelect,
  hidden = false,
}: Props) {
  const layerModeId = useId();
  const [cloudsVisible, setCloudsVisible] = useState(true);
  const [hazeVisible, setHazeVisible] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [lineLayerModes, setLineLayerModes] = useState<
    Record<LineVectorLayerName, LineVectorLayerMode>
  >({
    roads: 'off',
    waterways: 'off',
  });
  const [vectorLayersVisible, setVectorLayersVisible] = useState<
    Record<Exclude<VectorLayerName, LineVectorLayerName>, boolean>
  >({
    naturalWater: false,
    places: false,
  });

  useEffect(() => {
    viewer?.setCloudsEnabled(cloudsVisible);
  }, [viewer, cloudsVisible]);

  useEffect(() => {
    viewer?.setHazeEnabled(hazeVisible);
  }, [viewer, hazeVisible]);

  useEffect(() => {
    setAutoRotate(viewer?.autoRotate ?? false);
    if (!viewer) return;
    const onAutoRotateChanged = (event: { enabled: boolean }) => setAutoRotate(event.enabled);
    viewer.addEventListener('autoRotateChanged', onAutoRotateChanged);
    return () => viewer.removeEventListener('autoRotateChanged', onAutoRotateChanged);
  }, [viewer]);

  useEffect(() => {
    if (!viewer) return;
    viewer.setLineVectorLayerMode('roads', lineLayerModes.roads);
    viewer.setLineVectorLayerMode('waterways', lineLayerModes.waterways);
  }, [viewer, lineLayerModes]);

  useEffect(() => {
    if (!viewer) return;
    viewer.setVectorLayerVisible('naturalWater', vectorLayersVisible.naturalWater);
    viewer.setVectorLayerVisible('places', vectorLayersVisible.places);
  }, [viewer, vectorLayersVisible]);

  const toggleClouds = () => {
    if (!viewer) return;
    setCloudsVisible((previous) => !previous);
  };

  const toggleVectorLayer = (layer: Exclude<VectorLayerName, LineVectorLayerName>) => {
    setVectorLayersVisible((previous) => ({ ...previous, [layer]: !previous[layer] }));
  };

  if (hidden) return null;

  return (
    <div
      role="group"
      aria-label="3D map controls"
      className="fixed bottom-36 left-1/2 z-30 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-[#fafafa] p-1.5 shadow-xl sm:bottom-20 xl:bottom-4"
    >
      <Tooltip label="Reset camera">
        <button
          type="button"
          onClick={() => viewer?.resetCameraView()}
          disabled={!viewer}
          aria-label="Reset camera"
          className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-slate-800 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ResetCameraSvg />
        </button>
      </Tooltip>
      <Tooltip label="Orbit">
        <button
          type="button"
          onClick={() => onControlsModeChange('orbit')}
          aria-label="Orbit"
          aria-pressed={controlsMode === 'orbit'}
          className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 ${controlsMode === 'orbit' ? 'bg-emerald-300 text-slate-950' : 'text-slate-800 hover:bg-slate-200'}`}
        >
          <OrbitSvg />
        </button>
      </Tooltip>
      <Tooltip label="Map">
        <button
          type="button"
          onClick={() => onControlsModeChange('map')}
          aria-label="Map"
          aria-pressed={controlsMode === 'map'}
          className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 ${controlsMode === 'map' ? 'bg-emerald-300 text-slate-950' : 'text-slate-800 hover:bg-slate-200'}`}
        >
          <MapViewSvg />
        </button>
      </Tooltip>
      <Tooltip label="Auto rotation">
        <button
          type="button"
          onClick={() => viewer?.toggleAutoRotate()}
          disabled={!viewer}
          aria-label="Auto rotation"
          aria-pressed={autoRotate}
          className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:cursor-not-allowed disabled:opacity-40 ${autoRotate ? 'bg-emerald-300 text-slate-950' : 'text-slate-800 hover:bg-slate-200'}`}
        >
          <AutoRotationSvg />
        </button>
      </Tooltip>
      <div aria-hidden="true" className="mx-1 h-6 w-px bg-slate-300" />
      {!exploreHidden && (
        <>
          <ExploreLocations
            disabled={!viewer}
            selectedLocation={exploreLocation}
            onSelect={onExploreSelect}
          />
          <div aria-hidden="true" className="mx-1 h-6 w-px bg-slate-300" />
        </>
      )}
      <Popover
        title="Layers"
        side="top"
        align="center"
        width={360}
        content={
          <div className="space-y-3 px-1">
            <section aria-label="Atmosphere" className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                  Atmosphere
                </h4>
                <span
                  aria-label={`Automatic weather ${weather === 'auto' ? 'on' : 'off'}; controlled by the left-side weather button`}
                  className={`rounded-md px-2 py-0.5 text-[10px] ${weather === 'auto' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500'}`}
                >
                  {weather === 'auto' ? 'Auto active' : 'Manual'}
                </span>
              </div>
            <fieldset className="min-w-0">
              <legend className="mb-1 text-xs font-medium text-slate-800">Weather</legend>
              <div className="flex flex-wrap gap-x-2">
                {([
                  ['sunny', 'Sunny'],
                  ['overcast', 'Rainny'],
                ] as const).map(([mode, label]) => (
                  <label
                    key={mode}
                    className={`flex min-h-8 items-center gap-1.5 ${weather === 'auto' ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                  >
                    <input
                      type="radio"
                      name={`${layerModeId}-weather`}
                      value={mode}
                      checked={weather === mode}
                      disabled={weather === 'auto'}
                      onChange={() => onWeatherChange(mode)}
                      className="peer size-4 shrink-0 accent-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
                    />
                    <span className="text-xs text-slate-600 peer-checked:text-slate-900">
                      {label}
                    </span>
                  </label>
                ))}
              </div>
              {weather === 'auto' && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Managed by the left-side weather button.
                </p>
              )}
            </fieldset>
            <Tooltip label="Clouds" side="left">
              <ToggleSwitch
                label="Clouds"
                orientation="horizontal"
                checked={cloudsVisible}
                onCheckedChange={toggleClouds}
                checkedTrackClassName="bg-slate-800"
                className="flex w-full justify-between text-slate-800 focus-visible:outline-slate-700!"
              />
            </Tooltip>
            <Tooltip label="Distance fog and sky-horizon haze" side="left">
              <ToggleSwitch
                label="Haze"
                orientation="horizontal"
                checked={hazeVisible}
                onCheckedChange={setHazeVisible}
                disabled={!viewer}
                checkedTrackClassName="bg-slate-800"
                className="flex w-full justify-between text-slate-800 focus-visible:outline-slate-700!"
              />
            </Tooltip>
            </section>
            <section aria-label="Map features" className="space-y-1.5 border-t border-slate-200 pt-2">
              <h4 className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                Map features
              </h4>
            {(
              [
                ['roads', 'Roads'],
                ['waterways', 'Waterways'],
              ] as const
            ).map(([layer, label]) => (
              <fieldset key={layer} className="min-w-0">
                <legend className="mb-1 text-xs font-medium text-slate-800">{label}</legend>
                <div className="flex flex-wrap gap-x-2">
                  {(
                    [
                      ['off', 'Off'],
                      ['labels', 'Labels'],
                      ['labels-and-lines', 'Labels + lines'],
                    ] as const
                  ).map(([mode, modeLabel]) => (
                    <label key={mode} className="flex min-h-8 cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name={`${layerModeId}-${layer}`}
                        value={mode}
                        checked={lineLayerModes[layer] === mode}
                        onChange={() =>
                          setLineLayerModes((previous) => ({
                            ...previous,
                            [layer]: mode,
                          }))
                        }
                        className="peer size-4 shrink-0 accent-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
                      />
                      <span className="text-[11px] text-slate-600 peer-checked:text-slate-900">
                        {modeLabel}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {(
              [
                ['naturalWater', 'Natural water'],
                ['places', 'Places'],
              ] as const
            ).map(([layer, label]) => (
              <Tooltip key={layer} label={label} side="left">
                <ToggleSwitch
                  label={label}
                  orientation="horizontal"
                  checked={vectorLayersVisible[layer]}
                  onCheckedChange={() => toggleVectorLayer(layer)}
                  checkedTrackClassName="bg-slate-800"
                  className="flex w-full justify-between text-slate-800 focus-visible:outline-slate-700!"
                />
              </Tooltip>
            ))}
            </section>
          </div>
        }
      >
        <button
          type="button"
          aria-label="Layers"
          className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-slate-800 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
        >
          <LayersSvg />
        </button>
      </Popover>
    </div>
  );
}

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
          <div className=" px-2">
            <fieldset className="space-y-1 py-1">
              <legend className="text-xs">Weather</legend>
              <div className="flex gap-1">
                {([
                  ['sunny', 'Sunny'],
                  ['overcast', 'Overcast'],
                ] as const).map(([mode, label]) => (
                  <label
                    key={mode}
                    className={`flex min-w-0 flex-1 ${weather === 'auto' ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                  >
                    <input
                      type="radio"
                      name={`${layerModeId}-weather`}
                      value={mode}
                      checked={weather === mode}
                      disabled={weather === 'auto'}
                      onChange={() => onWeatherChange(mode)}
                      className="peer sr-only"
                    />
                    <span className="flex min-h-8 w-full items-center justify-center rounded-full border border-jade-border-soft px-1 text-center font-share-tech-mono text-[11px] text-jade-text-muted peer-checked:border-slate-800 peer-checked:bg-slate-800 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-slate-700">
                      {label}
                    </span>
                  </label>
                ))}
                <span
                  aria-label={`Automatic weather ${weather === 'auto' ? 'on' : 'off'}; controlled by the left-side weather button`}
                  className={`flex min-h-8 min-w-0 flex-1 items-center justify-center rounded-full border px-1 text-center font-share-tech-mono text-[11px] ${weather === 'auto' ? 'border-slate-800 bg-slate-800 text-white' : 'border-jade-border-soft text-jade-text-muted'}`}
                >
                  Auto
                </span>
              </div>
            </fieldset>
            <Tooltip label="Clouds" side="left">
              <ToggleSwitch
                label="Clouds"
                orientation="vertical"
                checked={cloudsVisible}
                onCheckedChange={toggleClouds}
                checkedTrackClassName="bg-slate-800"
                className="flex w-full justify-between text-jade-text focus-visible:outline-slate-700!"
              />
            </Tooltip>
            {(
              [
                ['roads', 'Roads'],
                ['waterways', 'Waterways'],
              ] as const
            ).map(([layer, label]) => (
              <fieldset key={layer} className="space-y-1 py-1">
                <legend className="text-xs">{label}</legend>
                <div className="flex gap-1">
                  {(
                    [
                      ['off', 'Off'],
                      ['labels', 'Labels'],
                      ['labels-and-lines', 'Labels + lines'],
                    ] as const
                  ).map(([mode, modeLabel]) => (
                    <label key={mode} className="flex min-w-0 flex-1 cursor-pointer">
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
                        className="peer sr-only"
                      />
                      <span className="flex min-h-8 w-full items-center justify-center font-share-tech-mono rounded-full border border-jade-border-soft px-1 text-center text-[11px] text-jade-text-muted peer-checked:border-slate-800 peer-checked:bg-slate-800 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-slate-700">
                        {modeLabel}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {(
              [
                ['naturalWater', 'Natural'],
                ['places', 'Places'],
              ] as const
            ).map(([layer, label]) => (
              <Tooltip key={layer} label={label} side="left">
                <ToggleSwitch
                  label={label}
                  orientation="vertical"
                  checked={vectorLayersVisible[layer]}
                  onCheckedChange={() => toggleVectorLayer(layer)}
                  checkedTrackClassName="bg-slate-800"
                  className="flex w-full justify-between text-jade-text focus-visible:!outline-slate-700"
                />
              </Tooltip>
            ))}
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

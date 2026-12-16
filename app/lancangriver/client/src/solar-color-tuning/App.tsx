import { useEffect, useRef, useState } from 'react';
import { ResetIcon } from '@radix-ui/react-icons';
import { Button, IconButton, Tab } from '@/_components';
import {
  SOLAR_COLOR_KEYFRAMES,
  type SolarColorKeyframe,
} from '../photoview-in-3d/environment/_solar';
import { createPreview } from './preview';

const COLOR_FIELDS: Array<{ key: keyof Omit<SolarColorKeyframe, 'elevation'>; label: string }> = [
  { key: 'sunColor', label: 'Sun color' },
  { key: 'sunAmbient', label: 'Sun ambient' },
  { key: 'coronaColor', label: 'Corona color' },
  { key: 'flareColor', label: 'Flare color' },
  { key: 'skyZenith', label: 'Sky zenith' },
  { key: 'skyHorizon', label: 'Sky horizon' },
  { key: 'skyHaze', label: 'Sky haze' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<ReturnType<typeof createPreview> | null>(null);
  const [elevation, setElevation] = useState(16);
  const [keyframes, setKeyframes] = useState(() =>
    SOLAR_COLOR_KEYFRAMES.map((frame) => ({ ...frame })),
  );
  const [selectedFrame, setSelectedFrame] = useState(() =>
    String(SOLAR_COLOR_KEYFRAMES.find((frame) => frame.elevation === 16)?.elevation
      ?? SOLAR_COLOR_KEYFRAMES[0].elevation),
  );
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    try {
      const preview = createPreview(mountRef.current);
      previewRef.current = preview;
      return () => {
        previewRef.current = null;
        preview.dispose();
      };
    } catch (failure) {
      console.error('Failed to create solar color preview:', failure);
      setError(failure instanceof Error ? failure.message : 'Unable to create the 3D preview.');
    }
  }, []);

  const changeElevation = (value: number) => {
    setElevation(value);
    previewRef.current?.setElevation(value, keyframes);
  };

  const changeColor = (
    index: number,
    key: keyof Omit<SolarColorKeyframe, 'elevation'>,
    value: string,
  ) => {
    const updated = keyframes.map((frame, i) => i === index ? { ...frame, [key]: value } : frame);
    setKeyframes(updated);
    setCopyStatus(null);
    setCopyError(null);
    previewRef.current?.setElevation(elevation, updated);
  };

  const copyKeyframes = async () => {
    setCopyStatus(null);
    setCopyError(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(JSON.stringify(keyframes, null, 2));
      setCopyStatus('Keyframes copied as JSON.');
    } catch (failure) {
      console.error('Failed to copy solar keyframes:', failure);
      setCopyError(failure instanceof Error ? failure.message : 'Could not copy keyframes.');
    }
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-jade-foundation text-jade-text">
      <div ref={mountRef} className="h-full w-full" aria-label="3D terrain and cloud preview" />
      <section className="absolute left-4 top-4 max-h-[calc(100dvh-2rem)] w-[min(27rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-jade-border bg-jade-panel/95 p-4 shadow-xl">
        <h1 className="text-lg font-semibold">Solar Color Tuning</h1>
        <p className="mt-1 text-sm text-jade-text-muted">
          Edit a keyframe to update the preview. Copy the JSON to replace the keyframes in{' '}
          <code>photoview-in-3d/environment/_solar.ts</code>. Drag the scene to orbit.
        </p>
        <label htmlFor="solar-elevation" className="mt-4 flex justify-between text-sm font-medium">
          <span>Solar elevation</span>
          <output htmlFor="solar-elevation">{elevation}&deg;</output>
        </label>
        <input
          id="solar-elevation"
          className="mt-2 w-full accent-jade-river"
          type="range"
          min="-18"
          max="90"
          step="1"
          value={elevation}
          onChange={(event) => changeElevation(Number(event.target.value))}
        />
        <div className="flex justify-between text-xs text-jade-text-muted">
          <span>-18&deg; night</span>
          <span>90&deg; high sun</span>
        </div>
        <Tab
          className="mt-4"
          listClassName="overflow-x-auto"
          triggerClassName="shrink-0 px-2"
          value={selectedFrame}
          onValueChange={(value) => {
            setSelectedFrame(value);
            changeElevation(Number(value));
          }}
          items={keyframes.map((frame, index) => ({
            value: String(frame.elevation),
            label: `${frame.elevation}°`,
            content: (
              <div className="space-y-2">
                {COLOR_FIELDS.map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-2">
                    <label className="flex min-w-0 flex-1 items-center justify-between gap-3">
                      <span className="min-w-0 truncate">{label}</span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
                        {frame[key]}
                        <input
                          type="color"
                          aria-label={`${label} at ${frame.elevation} degrees`}
                          value={frame[key]}
                          onChange={(event) => changeColor(index, key, event.currentTarget.value)}
                          className="h-8 w-10 cursor-pointer"
                        />
                      </span>
                    </label>
                    <IconButton
                      size="xs"
                      aria-label={`Reset ${label} at ${frame.elevation} degrees`}
                      title={`Reset ${label} to its source value`}
                      disabled={frame[key].toLowerCase() === SOLAR_COLOR_KEYFRAMES[index][key].toLowerCase()}
                      onClick={() => changeColor(index, key, SOLAR_COLOR_KEYFRAMES[index][key])}
                    >
                      <ResetIcon aria-hidden="true" />
                    </IconButton>
                  </div>
                ))}
              </div>
            ),
          }))}
        />
        <div className="mt-4">
          <Button size="sm" onClick={() => void copyKeyframes()}>Copy keyframes JSON</Button>
          {copyStatus && <p role="status" className="mt-2 text-sm">{copyStatus}</p>}
          {copyError && <p role="alert" className="mt-2 text-sm text-jade-error">{copyError}</p>}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-jade-error">{error}</p>}
      </section>
    </main>
  );
}

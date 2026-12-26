import { useCallback, useEffect, useRef, useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer, SceneWeather } from '../viewer/_viewer';
import { WeatherService, type WeatherSample } from './weatherService';

export type WeatherMode = SceneWeather | 'auto';

type WeatherStatus =
  | { kind: 'idle' }
  | { kind: 'loading'; source: 'current' | 'photo' }
  | { kind: 'ready'; source: 'current' | 'photo'; sample: WeatherSample }
  | { kind: 'error'; message: string };

export function useSceneWeather(
  viewer: PhotoviewViewer | null,
  tourActive: boolean,
  tourPhoto: PhotoRecord | null,
) {
  const [manualMode, setManualModeState] = useState<SceneWeather>('sunny');
  const [currentWeatherEnabled, setCurrentWeatherEnabled] = useState(false);
  const [photoWeatherEnabled, setPhotoWeatherEnabled] = useState(false);
  const usePhotoWeather = tourActive && photoWeatherEnabled;
  const automatic = currentWeatherEnabled || usePhotoWeather;
  const mode: WeatherMode = automatic ? 'auto' : manualMode;
  const activePhoto = usePhotoWeather ? tourPhoto : null;
  const [status, setStatus] = useState<WeatherStatus>({ kind: 'idle' });
  const [coverage, setCoverage] = useState<{ target: number; measured: number } | null>(null);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [locationVersion, setLocationVersion] = useState(0);
  const [service] = useState(() => new WeatherService());
  const forceCurrent = useRef(false);

  const toggleAutomatic = useCallback(() => {
    if (currentWeatherEnabled) {
      service.cancel();
      forceCurrent.current = false;
      setCurrentWeatherEnabled(false);
    } else {
      forceCurrent.current = true;
      setCurrentWeatherEnabled(true);
    }
  }, [currentWeatherEnabled, service]);

  const setManualMode = useCallback((weather: SceneWeather) => {
    if (!automatic) setManualModeState(weather);
  }, [automatic]);

  useEffect(() => {
    if (!viewer) return;
    const changed = () => setLocationVersion((version) => version + 1);
    const coverageChanged = (event: {
      targetPercent: number | null; measuredPercent: number | null; errorMessage: string | null;
    }) => {
      setCoverage(event.targetPercent === null || event.measuredPercent === null
        ? null
        : { target: event.targetPercent, measured: event.measuredPercent });
      setCoverageError(event.errorMessage);
    };
    viewer.addEventListener('locationChanged', changed);
    viewer.addEventListener('cloudCoverageChanged', coverageChanged);
    return () => {
      viewer.removeEventListener('locationChanged', changed);
      viewer.removeEventListener('cloudCoverageChanged', coverageChanged);
    };
  }, [viewer]);

  useEffect(() => () => service.cancel(), [service]);

  useEffect(() => {
    if (!viewer) return;
    if (!automatic) {
      service.cancel();
      forceCurrent.current = false;
      viewer.setWeather(manualMode);
      setStatus({ kind: 'idle' });
      return;
    }

    let stale = false;
    const source = usePhotoWeather ? 'photo' : 'current';
    setStatus({ kind: 'loading', source });
    const load = async () => {
      try {
        let result: WeatherSample;
        if (usePhotoWeather) {
          if (!activePhoto) {
            service.cancel();
            throw new Error('The active journey photo is unavailable.');
          }
          result = await service.historical(activePhoto);
        } else {
          const location = viewer.tileGrid?.chip;
          if (!location) {
            service.cancel();
            throw new Error('The scene location is unavailable.');
          }
          const force = forceCurrent.current;
          forceCurrent.current = false;
          result = await service.current(location, force);
        }
        if (stale) return;
        viewer.setWeather(result.weather, result.cloudCover, result.weatherCode);
        setStatus({ kind: 'ready', source, sample: result });
      } catch (error) {
        if (stale) return;
        service.cancel();
        console.error('Failed to update automatic scene weather:', error);
        setStatus({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Could not load weather.',
        });
      }
    };
    void load();
    return () => { stale = true; };
  }, [viewer, automatic, manualMode, usePhotoWeather, activePhoto, locationVersion, service]);

  return {
    mode, setManualMode, status, coverage, coverageError, toggleAutomatic,
    currentWeatherEnabled, photoWeatherEnabled, setPhotoWeatherEnabled,
  };
}

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { Vector3 } from 'three';
import type { JourneyBuildResult, JourneyGeoNode, PhotoRecord } from '@/photos/types';
import { readMusicPreferences, type MusicSource } from '@/photos/music';
import type { PhotoviewViewer } from '../viewer/_viewer';
import {
  buildPhotoTour,
  buildTourVisits,
  initialTourState,
  tourReducer,
  type TourMode,
  type TourVisit,
} from './_tour';
import { flyToTourPhoto } from './_tourScene';
import { FirstPersonCamera } from './_firstPersonCamera';
import { waitForTransition, WorldTransition } from './_worldTransition';
import { useTourElapsedTimeLabel } from './TourElapsedTimeLabel';

const EMPTY_PHOTOS: readonly PhotoRecord[] = [];
const LOCATION_PREVIEW_PHASES = ['entering', 'arrow', 'distance', 'overview', 'exiting'] as const;
export const LOCATION_PREVIEW_DURATIONS = {
  entering: 250,
  arrow: 6000,
  distance: 2000,
  overview: 6000,
  exiting: 250,
};

export type LocationPreview = {
  origin: TourVisit;
  destination: TourVisit;
  phase: (typeof LOCATION_PREVIEW_PHASES)[number];
  remaining: number;
  activeSince: number | null;
  presented: boolean;
};

async function waitForTourWorld(
  viewer: PhotoviewViewer,
  photo: PhotoRecord,
  signal: AbortSignal,
): Promise<'ready' | 'failed' | 'outside' | 'aborted'> {
  const chip = viewer.photosManager.chip;
  const grid = viewer.tileGrid;
  if (!chip || !grid) throw new Error('The photo journey location is unavailable.');
  let markersReady = false;
  let markerError: unknown = null;
  void chip.ready.then(
    () => {
      markersReady = true;
    },
    (error: unknown) => {
      markerError = error;
    },
  );
  const deadline = performance.now() + 60_000;
  while (!signal.aborted) {
    if (viewer.photosManager.chip !== chip || viewer.tileGrid !== grid) {
      throw new Error('The location changed while loading the photo journey.');
    }
    if (markerError !== null) throw markerError;
    if (markersReady) {
      const marker = chip.photos.find((item) => item.rec.id === photo.id)?.marker;
      if (!marker) throw new Error('The journey media marker is unavailable in this location.');
      const terrain = grid.getTourTerrainStatus(marker.position);
      if (terrain !== 'loading') return terrain;
    }
    if (performance.now() >= deadline)
      throw new Error('Loading the photo journey location timed out.');
    await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
  }
  return 'aborted';
}

export function usePhotoTour(
  viewer: PhotoviewViewer,
  geoNode: JourneyGeoNode | null,
  journey: JourneyBuildResult | null,
  onOpenGeoNode: (node: JourneyGeoNode) => Promise<void>,
  blocked: boolean,
) {
  const photos = geoNode?.photos ?? EMPTY_PHOTOS;
  const allPhotos = journey?.records ?? EMPTY_PHOTOS;
  const chipData = useMemo(() => buildPhotoTour(photos), [photos]);
  const allData = useMemo(() => buildPhotoTour(allPhotos), [allPhotos]);
  const photoNodes = useMemo(() => {
    const nodes = new Map<string, JourneyGeoNode>();
    for (const node of journey?.geoNodes ?? []) {
      for (const photo of node.photos) nodes.set(photo.id, node);
    }
    return nodes;
  }, [journey]);
  const allVisits = useMemo(
    () => buildTourVisits(allData.stops, photoNodes),
    [allData.stops, photoNodes],
  );
  const chipVisits = useMemo(() => {
    const nodes = new Map<string, JourneyGeoNode>();
    if (geoNode) for (const stop of chipData.stops) nodes.set(stop.photo.id, geoNode);
    return buildTourVisits(chipData.stops, nodes);
  }, [chipData.stops, geoNode]);
  const [state, dispatch] = useReducer(tourReducer, initialTourState);
  const [music, setMusic] = useState<{ source: MusicSource | null; error: string | null }>({
    source: null,
    error: null,
  });
  const [loading, setLoading] = useState(false);
  const [worldLoading, setWorldLoading] = useState(false);
  const [departurePhase, setDeparturePhase] = useState<'orienting' | 'looking-ahead' | null>(null);
  const [locationPreview, setLocationPreview] = useState<LocationPreview | null>(null);
  const [arrivedVisit, setArrivedVisit] = useState<{ run: number; visit: TourVisit } | null>(null);
  const installedVisit = useRef<{ run: number; visit: TourVisit } | null>(null);
  const [arrivedPhoto, setArrivedPhoto] = useState<{ run: number; id: string } | null>(null);
  const [presentedPhoto, setPresentedPhoto] = useState<{ run: number; id: string } | null>(null);
  const presentedPhotoRef = useRef<{ run: number; id: string } | null>(null);
  const presentationWaiters = useRef(new Set<() => void>());
  const endedVideoKeys = useRef(new Set<string>());
  const videoEndWaiters = useRef(new Map<string, () => void>());
  const previewRef = useRef<LocationPreview | null>(null);
  const previewReady = useRef<{ preview: LocationPreview; resolve: () => void } | null>(null);
  const data = state.mode === 'all' ? allData : chipData;
  const visits = state.mode === 'all' ? allVisits : chipVisits;
  const flight = useRef<AbortController | null>(null);
  const snapshot = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const selecting = useRef(false);
  const switching = useRef(false);
  const pendingWorld = useRef<PhotoviewViewer['tileGrid']>(null);
  const failedWorld = useRef<string | null>(null);
  const startIndex = useRef(0);
  const openGeoNode = useRef(onOpenGeoNode);
  openGeoNode.current = onOpenGeoNode;
  const firstPersonCamera = useRef(new FirstPersonCamera());
  const worldTransition = useRef(new WorldTransition());
  const stateRef = useRef(state);
  stateRef.current = state;
  const active = state.status !== 'idle';
  const onOpeningComplete = useCallback((run: number) => {
    dispatch({ type: 'opening-complete', run });
  }, []);
  const currentStop = active
    ? (data.stops[state.firstPerson ? state.photoIndex : state.index] ?? null)
    : null;
  const elapsedStop =
    currentStop &&
    currentStop.photo.id === data.stops[state.index]?.photo.id &&
    arrivedPhoto?.run === state.run &&
    arrivedPhoto.id === currentStop.photo.id &&
    presentedPhoto?.run === state.run &&
    presentedPhoto.id === currentStop.photo.id
      ? currentStop
      : null;
  const { elapsedLabel, onElapsedLabelTyped, waitForElapsedLabel } = useTourElapsedTimeLabel(
    elapsedStop,
    state.run,
    blocked,
  );

  const onPhotoPresented = useCallback(
    (id: string) => {
      const current = stateRef.current;
      const index = current.firstPerson ? current.photoIndex : current.index;
      if (current.status === 'idle' || data.stops[index]?.photo.id !== id) return;
      const value = { run: current.run, id };
      presentedPhotoRef.current = value;
      setPresentedPhoto((previous) =>
        previous?.run === value.run && previous.id === id ? previous : value,
      );
      presentationWaiters.current.forEach((notify) => notify());
    },
    [data.stops],
  );

  const waitForPhotoPresentation = useCallback((id: string, run: number, signal: AbortSignal) => {
    const ready = () =>
      presentedPhotoRef.current?.run === run && presentedPhotoRef.current.id === id;
    if (signal.aborted) return Promise.resolve(false);
    if (ready()) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const finish = (presented: boolean) => {
        presentationWaiters.current.delete(notify);
        signal.removeEventListener('abort', abort);
        resolve(presented);
      };
      const notify = () => {
        if (ready()) finish(true);
      };
      const abort = () => finish(false);
      presentationWaiters.current.add(notify);
      signal.addEventListener('abort', abort, { once: true });
    });
  }, []);

  const onVideoEnded = useCallback(
    (id: string, run: number) => {
      const current = stateRef.current;
      const index = current.firstPerson ? current.photoIndex : current.index;
      if (current.run !== run || data.stops[index]?.photo.id !== id) return;
      const key = `${run}:${id}`;
      endedVideoKeys.current.add(key);
      videoEndWaiters.current.get(key)?.();
    },
    [data.stops],
  );

  const waitForVideoEnd = useCallback((id: string, run: number, signal: AbortSignal) => {
    const key = `${run}:${id}`;
    if (signal.aborted) return Promise.resolve(false);
    if (endedVideoKeys.current.has(key)) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const finish = (ended: boolean) => {
        videoEndWaiters.current.delete(key);
        signal.removeEventListener('abort', abort);
        resolve(ended);
      };
      const abort = () => finish(false);
      videoEndWaiters.current.set(key, () => finish(true));
      signal.addEventListener('abort', abort, { once: true });
    });
  }, []);

  const onVideoError = useCallback(
    (id: string, run: number, message: string) => {
      const current = stateRef.current;
      const index = current.firstPerson ? current.photoIndex : current.index;
      if (current.run !== run || data.stops[index]?.photo.id !== id) return;
      dispatch({ type: 'fail', message: `Video playback failed. ${message}` });
    },
    [data.stops],
  );

  const clearPreview = useCallback(() => {
    previewRef.current = null;
    setLocationPreview(null);
  }, []);

  const onPreviewReady = useCallback((preview: LocationPreview) => {
    if (previewRef.current !== preview) return;
    preview.presented = true;
    if (previewReady.current?.preview === preview) previewReady.current.resolve();
  }, []);

  const pause = useCallback(() => {
    flight.current?.abort();
    dispatch({ type: 'pause' });
  }, []);

  const exit = useCallback(
    (restore = true) => {
      flight.current?.abort();
      clearPreview();
      firstPersonCamera.current.reset();
      failedWorld.current = null;
      pendingWorld.current = null;
      installedVisit.current = null;
      worldTransition.current.clear();
      setLoading(false);
      const view = snapshot.current;
      snapshot.current = null;
      setMusic({ source: null, error: null });
      dispatch({ type: 'exit' });
      if (restore && view) {
        const controller = new AbortController();
        flight.current = controller;
        void viewer
          .animateCameraTo(view.position, view.target, 700, controller.signal)
          .catch((error) => {
            console.error('Failed to restore the pre-journey camera:', error);
            dispatch({ type: 'fail', message: 'Could not restore the pre-journey camera.' });
          });
      }
    },
    [viewer, clearPreview],
  );

  const start = useCallback((mode: TourMode, restart = false) => {
    const stops = mode === 'all' ? allData.stops : chipData.stops;
    const selected = viewer.photosManager.selectedPhoto;
    const index = restart
      ? startIndex.current
      : mode === 'all' && selected
        ? stops.findIndex((stop) => stop.photo.id === selected.id)
        : 0;
    if (blocked || stops.length < (mode === 'all' ? 1 : 2) || index < 0 || index >= stops.length) {
      console.error(
        'Cannot start the photo journey: the selected photo or eligible stops are unavailable.',
      );
      return;
    }
    if (!active) {
      try {
        setMusic({ source: readMusicPreferences().source, error: null });
      } catch (error) {
        console.error('Failed to read Photo Journey background music:', error);
        const reason =
          error instanceof Error ? error.message : 'Music preferences could not be read.';
        setMusic({
          source: null,
          error: `Background music unavailable. ${reason} Check Photo Settings, then exit and start another journey.`,
        });
      }
    }
    flight.current?.abort();
    clearPreview();
    viewer.photosManager.hidePhoto();
    firstPersonCamera.current.reset();
    failedWorld.current = null;
    const selectedIndex = selected ? stops.findIndex((stop) => stop.photo.id === selected.id) : -1;
    const selectedVisit = (mode === 'all' ? allVisits : chipVisits)[selectedIndex];
    installedVisit.current =
      selectedVisit && viewer.photosManager.chip?.geoNode.chipKey === selectedVisit.node.chipKey
        ? { run: state.run + 1, visit: selectedVisit }
        : null;
    if (!restart) startIndex.current = index;
    if (mode === 'all') snapshot.current = null;
    else if (!snapshot.current) {
      snapshot.current = {
        position: viewer.camera.position.clone(),
        target: viewer.currentControls.target.clone(),
      };
    }
    endedVideoKeys.current.clear();
    if (viewer.autoRotate) viewer.toggleAutoRotate();
    const controller = new AbortController();
    flight.current = controller;
    void viewer.animateCameraTo(
      viewer.camera.position.clone(),
      viewer.currentControls.target.clone(),
      0,
      controller.signal,
    ).catch((error) => {
      if (controller.signal.aborted) return;
      console.error('Failed to hold the opening camera:', error);
      dispatch({ type: 'fail', message: 'Could not hold the opening camera.' });
    });
    dispatch({ type: 'start', mode, index });
  }, [
    viewer,
    allData.stops,
    chipData.stops,
    blocked,
    active,
    clearPreview,
    allVisits,
    chipVisits,
    state.run,
  ]);

  const select = useCallback(
    (index: number) => {
      flight.current?.abort();
      clearPreview();
      dispatch({ type: 'select', index: Math.max(0, Math.min(data.stops.length - 1, index)) });
    },
    [data.stops.length, clearPreview],
  );

  useEffect(() => {
    const sceneChanged = () => {
      if (!switching.current) exit(false);
    };
    const interrupted = () => {
      if (!switching.current) pause();
    };
    const selected = ({ photo }: { photo: PhotoRecord | null }) => {
      if (selecting.current || stateRef.current.status === 'idle' || !photo) return;
      const index = data.stops.findIndex((stop) => stop.photo.id === photo.id);
      if (index >= 0) select(index);
      else pause();
    };
    viewer.addEventListener('cameraInterrupted', interrupted);
    viewer.addEventListener('sceneChanged', sceneChanged);
    viewer.photosManager.addEventListener('photoSelected', selected);
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      flight.current?.abort();
      viewer.removeEventListener('cameraInterrupted', interrupted);
      viewer.removeEventListener('sceneChanged', sceneChanged);
      viewer.photosManager.removeEventListener('photoSelected', selected);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [viewer, data.stops, exit, pause, select]);

  useEffect(() => {
    if (blocked) {
      pause();
      clearPreview();
    }
  }, [blocked, pause, clearPreview]);

  useEffect(() => {
    try {
      const photo =
        active && state.photoSunlight
          ? data.stops[state.firstPerson ? state.photoIndex : state.index]?.photo
          : null;
      if (active && state.photoSunlight && !photo) {
        throw new Error('The photo for journey sunlight is unavailable.');
      }
      viewer.setPhotoSunlight(photo);
    } catch (error) {
      console.error('Failed to update photo journey sunlight:', error);
      dispatch({
        type: 'fail',
        message: error instanceof Error ? error.message : 'Could not update photo sunlight.',
      });
    }
  }, [
    viewer,
    active,
    data.stops,
    state.index,
    state.photoIndex,
    state.firstPerson,
    state.photoSunlight,
  ]);

  useEffect(() => () => viewer.setPhotoSunlight(null), [viewer]);

  useEffect(() => () => worldTransition.current.clear(), []);

  useEffect(() => {
    if (!active || blocked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const element = event.target;
      if (element instanceof HTMLElement && element.closest('[role="dialog"]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        exit();
        return;
      }
      if (
        element instanceof HTMLElement &&
        element.closest('input, textarea, select, button, [contenteditable]')
      )
        return;
      if (event.code === 'Space') {
        event.preventDefault();
        if (
          stateRef.current.autoplay ||
          stateRef.current.status === 'flying' ||
          stateRef.current.viewChanging
        )
          pause();
        else if (stateRef.current.status === 'ended') {
          start(stateRef.current.mode, true);
        } else dispatch({ type: 'resume' });
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        select(stateRef.current.index + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, blocked, exit, pause, select, start]);

  useEffect(() => {
    if (
      state.status === 'opening' ||
      (state.status !== 'flying' && !state.viewChanging) ||
      blocked
    ) return;
    const controller = new AbortController();
    flight.current = controller;
    const ownsNavigation = () =>
      !controller.signal.aborted &&
      flight.current === controller &&
      stateRef.current.navigation === state.navigation;
    const updateWorldLoading = (value: boolean) => {
      if (flight.current === controller) setWorldLoading(value);
    };
    controller.signal.addEventListener('abort', () => updateWorldLoading(false), { once: true });
    const photo = data.stops[state.index]?.photo;
    const visit = visits[state.index];
    if (!photo) {
      dispatch({ type: 'fail', message: 'The selected journey item is unavailable.' });
      return;
    }
    if (!visit) {
      dispatch({
        type: 'fail',
        message: 'The journey item does not belong to a timeline location.',
      });
      return;
    }
    let node: JourneyGeoNode | undefined;
    const navigate = async () => {
      if (!ownsNavigation()) return false;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let hold = worldTransition.current.active
        ? waitForTransition(reducedMotion ? 0 : 1700 / state.speed, controller.signal)
        : null;
      const prepareWorldTransition = async () => {
        if (!ownsNavigation()) return false;
        setLoading(true);
        updateWorldLoading(true);
        if (!worldTransition.current.active) {
          const position = viewer.camera.position.clone();
          const target = viewer.currentControls.target.clone();
          const offset = position.clone().sub(target);
          const lift = Math.min(1500, Math.max(300, offset.length() * 0.3));
          const back = offset.clone().setY(0);
          if (back.lengthSq() > 0) back.normalize().multiplyScalar(Math.min(1000, lift * 0.5));
          back.y = lift;
          const liftedTarget = state.firstPerson ? target.clone().add(back) : target;
          if (
            !(await viewer.animateCameraTo(
              position.add(back),
              liftedTarget,
              reducedMotion ? 0 : 1500 / state.speed,
              controller.signal,
              state.firstPerson,
            ))
          )
            return false;
        }
        if (!ownsNavigation()) return false;
        worldTransition.current.capture(viewer);
        hold ??= waitForTransition(reducedMotion ? 0 : 1700 / state.speed, controller.signal);
        return true;
      };
      if (state.mode === 'all') {
        node = photoNodes.get(photo.id);
        if (!node) throw new Error('The journey item does not belong to a timeline location.');
        const installed = installedVisit.current;
        const origin =
          installed?.run === state.run &&
          installed.visit.node.chipKey === viewer.photosManager.chip?.geoNode.chipKey
            ? installed.visit
            : null;
        if (origin && origin.node.chipKey !== node.chipKey) {
          let preview = previewRef.current;
          if (
            !preview ||
            preview.origin.key !== origin.key ||
            preview.destination.key !== visit.key
          ) {
            preview = {
              origin,
              destination: visit,
              phase: 'entering',
              remaining: reducedMotion ? 0 : LOCATION_PREVIEW_DURATIONS.entering,
              activeSince: null,
              presented: false,
            };
            previewRef.current = preview;
            setLocationPreview(preview);
          }
          while (preview.phase !== 'exiting' || preview.remaining > 0) {
            if (!preview.presented) {
              const ready = await new Promise<boolean>((resolve) => {
                if (controller.signal.aborted) {
                  resolve(false);
                  return;
                }
                const finish = (presented: boolean) => {
                  controller.signal.removeEventListener('abort', abort);
                  if (previewReady.current?.resolve === onReady) previewReady.current = null;
                  resolve(presented);
                };
                const onReady = () => finish(true);
                const abort = () => finish(false);
                previewReady.current = { preview, resolve: onReady };
                controller.signal.addEventListener('abort', abort, { once: true });
              });
              if (!ready || !ownsNavigation()) return false;
            }
            const presented = await new Promise<boolean>((resolve) => {
              if (controller.signal.aborted) {
                resolve(false);
                return;
              }
              const frame = requestAnimationFrame(() => {
                controller.signal.removeEventListener('abort', abort);
                resolve(true);
              });
              const abort = () => {
                cancelAnimationFrame(frame);
                resolve(false);
              };
              controller.signal.addEventListener('abort', abort, { once: true });
            });
            if (!presented || !ownsNavigation()) return false;
            const started = performance.now();
            const activePreview = preview;
            activePreview.activeSince = started;
            const retainRemaining = () => {
              activePreview.remaining = Math.max(
                0,
                activePreview.remaining - (performance.now() - started),
              );
              activePreview.activeSince = null;
            };
            controller.signal.addEventListener('abort', retainRemaining, { once: true });
            const finished = await waitForTransition(preview.remaining, controller.signal);
            controller.signal.removeEventListener('abort', retainRemaining);
            if (!finished || !ownsNavigation() || previewRef.current !== preview) return false;
            preview.remaining = 0;
            preview.activeSince = null;
            const phase =
              LOCATION_PREVIEW_PHASES[LOCATION_PREVIEW_PHASES.indexOf(preview.phase) + 1];
            if (!phase) break;
            preview = {
              ...preview,
              phase,
              remaining:
                reducedMotion && phase === 'exiting' ? 0 : LOCATION_PREVIEW_DURATIONS[phase],
              presented: false,
            };
            previewRef.current = preview;
            setLocationPreview(preview);
          }
          setLocationPreview(null);
        } else if (previewRef.current) {
          clearPreview();
        }
        const openWorld = async (destination: JourneyGeoNode) => {
          if (!(await prepareWorldTransition()) || !ownsNavigation()) return false;
          setLoading(true);
          firstPersonCamera.current.reset();
          switching.current = true;
          let opening: Promise<void>;
          try {
            opening = openGeoNode.current(destination);
            pendingWorld.current = viewer.tileGrid;
            if (viewer.photosManager.chip?.geoNode.chipKey === destination.chipKey) {
              installedVisit.current = { run: state.run, visit };
            }
          } finally {
            switching.current = false;
          }
          await opening;
          return ownsNavigation();
        };
        if (
          viewer.photosManager.chip?.geoNode.chipKey !== node.chipKey ||
          failedWorld.current === node.chipKey
        ) {
          if (!(await openWorld(node))) return false;
        } else if (pendingWorld.current && pendingWorld.current === viewer.tileGrid) {
          setLoading(true);
          updateWorldLoading(true);
        }
        if (!ownsNavigation()) return false;
        if (state.waitForTiles) {
          setLoading(true);
          let readiness = await waitForTourWorld(viewer, photo, controller.signal);
          if (readiness === 'outside') {
            if (
              !(await openWorld({
                ...node,
                representativeLat: photo.lat,
                representativeLng: photo.lng,
              }))
            )
              return false;
            if (!ownsNavigation()) return false;
            readiness = await waitForTourWorld(viewer, photo, controller.signal);
          }
          if (readiness === 'outside')
            throw new Error('The journey item is outside the loaded terrain.');
          if (!ownsNavigation()) return false;
        }
        if (hold && !(await hold)) return false;
        if (!ownsNavigation()) return false;
        failedWorld.current = null;
        pendingWorld.current = null;
        setLoading(false);
        updateWorldLoading(false);
        const current = stateRef.current;
        const progressIndex = current.firstPerson ? current.photoIndex : current.index;
        viewer.photosManager.setTourProgress(
          data.stops[progressIndex]?.photo.id ?? null,
          current.showVisited ? current.visited : new Set(),
          data.stops[progressIndex + 1]?.photo.id ?? null,
          data.stops[progressIndex + 2]?.photo.id ?? null,
        );
      } else if (state.waitForTiles) {
        setLoading(true);
        const readiness = await waitForTourWorld(viewer, photo, controller.signal);
        if (!ownsNavigation() || readiness === 'aborted') return false;
        setLoading(false);
      }
      if (!ownsNavigation()) return false;
      const selectPhoto = () => {
        selecting.current = true;
        try {
          if (viewer.photosManager.selectedPhoto?.id !== photo.id)
            viewer.selectPhoto(photo, 'tour');
        } finally {
          selecting.current = false;
        }
      };
      if (!state.firstPerson) selectPhoto();
      const fly = () => {
        if (!state.firstPerson) {
          firstPersonCamera.current.reset();
          return flyToTourPhoto(viewer, photo, state.speed, controller.signal);
        }
        return firstPersonCamera.current.flyTo(
          viewer,
          photo,
          state.speed,
          controller.signal,
          state.cameraHeight,
        );
      };
      const [finished, revealed] = await Promise.all([
        fly(),
        worldTransition.current.fade(reducedMotion ? 0 : 1800 / state.speed, controller.signal),
      ]);
      if (finished && revealed && ownsNavigation() && state.firstPerson) selectPhoto();
      return finished && revealed;
    };
    void navigate()
      .then((finished) => {
        if (!ownsNavigation()) return;
        if (finished) {
          if (state.status === 'flying') {
            setArrivedPhoto({ run: state.run, id: photo.id });
            installedVisit.current = { run: state.run, visit };
            setArrivedVisit((current) =>
              current?.run === state.run && current.visit.key === visit.key
                ? current
                : { run: state.run, visit },
            );
          }
          dispatch(
            state.status === 'flying' ? { type: 'arrive', id: photo.id } : { type: 'view-ready' },
          );
        } else dispatch({ type: 'pause' });
      })
      .catch((error) => {
        if (!ownsNavigation()) return;
        controller.abort();
        if (state.mode === 'all' && node) failedWorld.current = node.chipKey;
        setLoading(false);
        console.error('Photo journey flight failed:', error);
        dispatch({
          type: 'fail',
          message: error instanceof Error ? error.message : 'Photo journey flight failed.',
        });
      });
    return () => {
      controller.abort();
      setLoading(false);
    };
  }, [
    viewer,
    data.stops,
    photoNodes,
    visits,
    state.run,
    state.mode,
    state.index,
    state.navigation,
    state.status,
    state.speed,
    state.firstPerson,
    state.cameraHeight,
    state.viewChanging,
    state.waitForTiles,
    blocked,
    clearPreview,
  ]);

  useEffect(() => {
    if (state.status !== 'holding' || state.viewChanging || blocked) return;
    const controller = new AbortController();
    flight.current = controller;
    const depart = async () => {
      const current = data.stops[state.index]?.photo;
      if (!current) throw new Error('The current journey item is unavailable.');
      if (!(await waitForPhotoPresentation(current.id, state.run, controller.signal))) return;
      if (!(await waitForElapsedLabel(controller.signal))) return;
      if (current.mediaType === 'video') {
        if (!(await waitForVideoEnd(current.id, state.run, controller.signal))) return;
      } else if (
        !(await waitForTransition(
          (state.firstPerson ? 2000 : 3000) / state.speed,
          controller.signal,
        ))
      ) {
        return;
      }
      const next = data.stops[state.index + 1]?.photo;
      if (!next) {
        dispatch({ type: 'end' });
        return;
      }
      if (state.firstPerson) {
        setDeparturePhase('orienting');
        const result = await firstPersonCamera.current.orientToNext(
          viewer,
          current,
          next,
          state.speed,
          controller.signal,
        );
        if (result === 'aborted') {
          if (!controller.signal.aborted) dispatch({ type: 'pause' });
          return;
        }
        if (result === 'oriented') {
          setDeparturePhase('looking-ahead');
          if (!(await waitForTransition(700 / state.speed, controller.signal))) return;
        }
      }
      setDeparturePhase(null);
      if (
        !controller.signal.aborted &&
        flight.current === controller &&
        stateRef.current.navigation === state.navigation
      ) {
        dispatch({ type: 'select', index: state.index + 1, autoplay: true });
      }
    };
    void depart().catch((error) => {
      if (controller.signal.aborted) return;
      console.error('Photo journey departure failed:', error);
      dispatch({
        type: 'fail',
        message: error instanceof Error ? error.message : 'Photo journey departure failed.',
      });
    });
    return () => {
      controller.abort();
      setDeparturePhase(null);
    };
  }, [
    viewer,
    state.status,
    state.index,
    state.navigation,
    state.run,
    state.speed,
    state.firstPerson,
    state.viewChanging,
    data.stops,
    blocked,
    waitForElapsedLabel,
    waitForPhotoPresentation,
    waitForVideoEnd,
  ]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const chip = viewer.photosManager.chip;
    void chip?.ready
      .then(() => {
        if (cancelled || viewer.photosManager.chip !== chip) return;
        const current = stateRef.current;
        const progressIndex = current.firstPerson ? current.photoIndex : current.index;
        viewer.photosManager.setTourProgress(
          data.stops[progressIndex]?.photo.id ?? null,
          current.showVisited ? current.visited : new Set(),
          data.stops[progressIndex + 1]?.photo.id ?? null,
          data.stops[progressIndex + 2]?.photo.id ?? null,
        );
      })
      .catch((error) => {
        if (cancelled || viewer.photosManager.chip !== chip) return;
        console.error('Photo journey markers failed to load:', error);
        dispatch({ type: 'fail', message: 'Could not load the photo journey markers.' });
      });
    return () => {
      cancelled = true;
      viewer.photosManager.setTourProgress(null, new Set(), null, null);
    };
  }, [viewer, data.stops, active]);

  useEffect(() => {
    if (!active) return;
    const progressIndex = state.firstPerson ? state.photoIndex : state.index;
    viewer.photosManager.setTourProgress(
      data.stops[progressIndex]?.photo.id ?? null,
      state.showVisited ? state.visited : new Set(),
      data.stops[progressIndex + 1]?.photo.id ?? null,
      data.stops[progressIndex + 2]?.photo.id ?? null,
    );
  }, [
    viewer,
    data.stops,
    active,
    state.index,
    state.photoIndex,
    state.firstPerson,
    state.visited,
    state.showVisited,
  ]);

  const destination = visits[state.index];
  useLayoutEffect(() => {
    setArrivedVisit((current) =>
      current && (!active || current.run !== state.run || current.visit.key !== destination?.key)
        ? null
        : current,
    );
  }, [active, state.run, destination?.key]);
  const addressLocation =
    active && arrivedVisit?.run === state.run && arrivedVisit.visit.key === destination?.key
      ? arrivedVisit.visit
      : null;
  return {
    data,
    chipData,
    allData,
    state,
    music,
    dispatch,
    active,
    loading,
    worldLoading,
    departurePhase,
    elapsedLabel,
    onElapsedLabelTyped,
    onPhotoPresented,
    onVideoEnded,
    onVideoError,
    locationPreview,
    addressLocation,
    onPreviewReady,
    onOpeningComplete,
    openingLocationCount: state.status === 'opening'
      ? new Set(visits.slice(state.index).flatMap((visit) =>
          visit ? [visit.node.chipKey] : [],
        )).size
      : 0,
    start,
    pause,
    select,
    exit,
  };
}

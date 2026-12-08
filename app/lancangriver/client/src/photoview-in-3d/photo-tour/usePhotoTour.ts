import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { Vector3 } from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import { buildPhotoTour, initialTourState, tourReducer } from './_tour';
import { flyToTourPhoto, TourRoute } from './_tourScene';
import { FirstPersonCamera } from './_firstPersonCamera';

export function usePhotoTour(viewer: PhotoviewViewer, photos: readonly PhotoRecord[], blocked: boolean) {
  const data = useMemo(() => buildPhotoTour(photos), [photos]);
  const [state, dispatch] = useReducer(tourReducer, initialTourState);
  const flight = useRef<AbortController | null>(null);
  const snapshot = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const selecting = useRef(false);
  const route = useRef<TourRoute | null>(null);
  const firstPersonCamera = useRef(new FirstPersonCamera());
  const stateRef = useRef(state);
  stateRef.current = state;
  const active = state.status !== 'idle';

  const pause = useCallback(() => {
    flight.current?.abort();
    dispatch({ type: 'pause' });
  }, []);

  const exit = useCallback((restore = true) => {
    flight.current?.abort();
    firstPersonCamera.current.reset();
    const view = snapshot.current;
    snapshot.current = null;
    dispatch({ type: 'exit' });
    if (restore && view) {
      const controller = new AbortController();
      flight.current = controller;
      void viewer.animateCameraTo(view.position, view.target, 700, controller.signal).catch((error) => {
        console.error('Failed to restore the pre-journey camera:', error);
        dispatch({ type: 'fail', message: 'Could not restore the pre-journey camera.' });
      });
    }
  }, [viewer]);

  const start = () => {
    if (blocked || data.stops.length < 2) return;
    flight.current?.abort();
    if (!snapshot.current) {
      snapshot.current = {
        position: viewer.camera.position.clone(),
        target: viewer.currentControls.target.clone(),
      };
    }
    dispatch({ type: 'start' });
  };

  const select = useCallback((index: number) => {
    flight.current?.abort();
    dispatch({ type: 'select', index: Math.max(0, Math.min(data.stops.length - 1, index)) });
  }, [data.stops.length]);

  useEffect(() => {
    const sceneChanged = () => {
      route.current?.dispose();
      route.current = null;
      exit(false);
    };
    const selected = ({ photo }: { photo: PhotoRecord | null }) => {
      if (selecting.current || stateRef.current.status === 'idle' || !photo) return;
      const index = data.stops.findIndex((stop) => stop.photo.id === photo.id);
      if (index >= 0) select(index);
      else pause();
    };
    viewer.addEventListener('cameraInterrupted', pause);
    viewer.addEventListener('sceneChanged', sceneChanged);
    viewer.photosManager.addEventListener('photoSelected', selected);
    const onVisibility = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      flight.current?.abort();
      viewer.removeEventListener('cameraInterrupted', pause);
      viewer.removeEventListener('sceneChanged', sceneChanged);
      viewer.photosManager.removeEventListener('photoSelected', selected);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [viewer, data.stops, exit, pause, select]);

  useEffect(() => {
    if (blocked) pause();
  }, [blocked, pause]);

  useEffect(() => {
    try {
      const photo = active && state.photoSunlight ? data.stops[state.index]?.photo : null;
      if (active && state.photoSunlight && !photo) {
        throw new Error('The photo for journey sunlight is unavailable.');
      }
      viewer.setPhotoSunlight(photo);
    } catch (error) {
      console.error('Failed to update photo journey sunlight:', error);
      dispatch({ type: 'fail', message: error instanceof Error ? error.message : 'Could not update photo sunlight.' });
    }
  }, [viewer, active, data.stops, state.index, state.photoSunlight]);

  useEffect(() => () => viewer.setPhotoSunlight(null), [viewer]);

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
      if (element instanceof HTMLElement &&
        (element.closest('input, textarea, select, button, [contenteditable]'))) return;
      if (event.code === 'Space') {
        event.preventDefault();
        if (stateRef.current.autoplay || stateRef.current.viewChanging) pause();
        else if (stateRef.current.status === 'ended') dispatch({ type: 'start' });
        else dispatch({ type: 'resume' });
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        select(stateRef.current.index + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, blocked, exit, pause, select]);

  useEffect(() => {
    if ((state.status !== 'flying' && !state.viewChanging) || blocked) return;
    const controller = new AbortController();
    flight.current = controller;
    const photo = data.stops[state.index]?.photo;
    if (!photo) {
      dispatch({ type: 'fail', message: 'The selected journey photo is unavailable.' });
      return;
    }
    selecting.current = true;
    try {
      if (viewer.photosManager.selectedPhoto?.id !== photo.id) viewer.selectPhoto(photo, 'tour');
    } finally {
      selecting.current = false;
    }
    if (!state.firstPerson) firstPersonCamera.current.reset();
    const navigation = state.firstPerson
      ? firstPersonCamera.current.flyTo(viewer, data.stops.map((stop) => stop.photo), state.index, state.speed, controller.signal)
      : flyToTourPhoto(viewer, photo, state.speed, controller.signal);
    void navigation.then((finished) => {
      if (controller.signal.aborted) return;
      if (finished) dispatch(state.status === 'flying' ? { type: 'arrive', id: photo.id } : { type: 'view-ready' });
      else dispatch({ type: 'pause' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error('Photo journey flight failed:', error);
      dispatch({ type: 'fail', message: error instanceof Error ? error.message : 'Photo journey flight failed.' });
    });
    return () => controller.abort();
  }, [viewer, data.stops, state.index, state.navigation, state.status, state.speed, state.firstPerson, state.viewChanging, blocked]);

  useEffect(() => {
    if (state.status !== 'holding' || state.viewChanging || blocked) return;
    const timer = window.setTimeout(() => {
      if (state.index === data.stops.length - 1) dispatch({ type: 'end' });
      else dispatch({ type: 'select', index: state.index + 1, autoplay: true });
    }, 3000 / state.speed);
    return () => window.clearTimeout(timer);
  }, [state.status, state.index, state.speed, state.viewChanging, data.stops.length, blocked]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const chip = viewer.photosManager.chip;
    void chip?.ready.then(() => {
      if (cancelled || viewer.photosManager.chip !== chip) return;
      route.current = new TourRoute(viewer, data.stops.map((stop) => stop.photo));
      const current = stateRef.current;
      route.current.update(current.index, current.visited, current.showRoute);
      viewer.photosManager.setTourProgress(
        data.stops[current.index]?.photo.id ?? null,
        current.showVisited ? current.visited : new Set(),
      );
    }).catch((error) => {
      if (cancelled) return;
      console.error('Photo journey route failed:', error);
      dispatch({ type: 'fail', message: 'Could not load the photo journey route.' });
    });
    return () => {
      cancelled = true;
      route.current?.dispose();
      route.current = null;
      viewer.photosManager.setTourProgress(null, new Set());
    };
  }, [viewer, data.stops, active]);

  useEffect(() => {
    if (!active) return;
    route.current?.update(state.index, state.visited, state.showRoute);
    viewer.photosManager.setTourProgress(
      data.stops[state.index]?.photo.id ?? null,
      state.showVisited ? state.visited : new Set(),
    );
  }, [viewer, data.stops, active, state.index, state.visited, state.showRoute, state.showVisited]);

  return { data, state, dispatch, active, start, pause, select, exit };
}

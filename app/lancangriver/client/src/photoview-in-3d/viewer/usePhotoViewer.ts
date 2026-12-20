import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { PhotoviewViewer, type PhotoMarkerPreviewState } from './_viewer';

export function usePhotoViewer(printAbortRef: RefObject<AbortController | null>) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewer, setViewer] = useState<PhotoviewViewer | null>(null);
  const [currentPhoto, setCurrentPhoto] = useState<PhotoRecord | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [videoPlaybackPrompt, setVideoPlaybackPrompt] = useState(false);
  const [photoMarkerPreview, setPhotoMarkerPreview] = useState<PhotoMarkerPreviewState | null>(
    null,
  );
  const [photoState, setPhotoState] = useState({
    selected: false,
    requested: false,
    loading: false,
    visible: false,
  });

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const instance = new PhotoviewViewer(mountEl, {
      onPhotoMarkerPreview: setPhotoMarkerPreview,
    });
    setViewer(instance);

    const handleSelected = (e: { photo: PhotoRecord | null }) => {
      setCurrentPhoto(e.photo);
      setPhotoError(null);
      setVideoPlaybackPrompt(false);
    };
    const handlePhotoFailed = (e: { message: string }) => setPhotoError(e.message);
    const handlePhotoLoading = (e: { photo: PhotoRecord | null }) => {
      if (e.photo) setPhotoError(null);
    };
    const handlePhotoUpdate = () => {
      const manager = instance.photosManager;
      setPhotoState({
        selected: !!manager.selectedPhoto,
        requested: manager.photoRequested,
        loading: manager.photoLoading,
        visible: !!manager.selected?.original?.visible,
      });
    };
    const handleVideoPlaybackChanged = (event: { photo: PhotoRecord | null; blocked: boolean }) => {
      setVideoPlaybackPrompt(event.blocked && event.photo?.mediaType === 'video');
    };

    instance.photosManager.addEventListener('photoSelected', handleSelected);
    instance.photosManager.addEventListener('photoFailed', handlePhotoFailed);
    instance.photosManager.addEventListener('photoLoadingChanged', handlePhotoLoading);
    instance.photosManager.addEventListener('update', handlePhotoUpdate);
    instance.photosManager.addEventListener('videoPlaybackChanged', handleVideoPlaybackChanged);

    return () => {
      instance.photosManager.removeEventListener('photoSelected', handleSelected);
      instance.photosManager.removeEventListener('photoFailed', handlePhotoFailed);
      instance.photosManager.removeEventListener('photoLoadingChanged', handlePhotoLoading);
      instance.photosManager.removeEventListener('update', handlePhotoUpdate);
      instance.photosManager.removeEventListener(
        'videoPlaybackChanged',
        handleVideoPlaybackChanged,
      );
      printAbortRef.current?.abort();
      instance.dispose();
      setViewer(null);
    };
  }, [printAbortRef]);

  return {
    mountRef,
    viewer,
    currentPhoto,
    setCurrentPhoto,
    photoError,
    setPhotoError,
    photoState,
    photoMarkerPreview,
    videoPlaybackPrompt,
  };
}

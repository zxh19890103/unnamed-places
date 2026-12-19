import { useState } from 'react';
import { createGeoNodeFromChip } from '@/photos/chips';
import type {
  JourneyBuildResult,
  JourneyGeoNode,
  JourneyPhotosCapacities,
  PhotoChipSelection,
  PhotoRecord,
} from '@/photos/types';
import type { PhotoviewViewer } from './viewer/_viewer';

type Options = {
  viewer: PhotoviewViewer | null;
  currentPhoto: PhotoRecord | null;
  setCurrentPhoto: (photo: PhotoRecord | null) => void;
  setPhotoError: (message: string | null) => void;
  closePhotoModal: () => void;
  onJourneyReload: () => void;
  onGeoOpen: () => void;
};

export function usePhotoJourney({
  viewer,
  currentPhoto,
  setCurrentPhoto,
  setPhotoError,
  closePhotoModal,
  onJourneyReload,
  onGeoOpen,
}: Options) {
  const [currentGeoNode, setCurrentGeoNode] = useState<JourneyGeoNode | null>(null);
  const [result, setResult] = useState<JourneyBuildResult | null>(null);

  const handlePhotoSelect = (
    photo: PhotoRecord,
    _geoNode: JourneyGeoNode,
    source: 'timeline' | 'photo-map' = 'timeline',
  ) => {
    setPhotoError(null);
    setCurrentPhoto(photo);
    viewer?.selectPhoto(photo, source);
  };

  const handleGeoOpen = async (geoNode: JourneyGeoNode) => {
    if (viewer) onGeoOpen();
    setPhotoError(null);
    setCurrentGeoNode(geoNode);
    await viewer?.openGeoNode(geoNode);
  };

  const handleGeoOpenByKey = (key: string) => {
    const node = result?.geoNodes.find((n) => n.chipKey === key);
    if (node) {
      handleGeoOpen(node);
    }
  };

  const handlePhotoChipSelect = (selection: PhotoChipSelection) => {
    if (!result?.lodHierarchy) {
      handleGeoOpenByKey(selection.chipId);
      return;
    }

    if (
      result.lodHierarchy.revision &&
      selection.revision &&
      result.lodHierarchy.revision !== selection.revision
    ) {
      console.warn('Ignoring stale photo-chip selection from outdated revision');
      return;
    }

    const { chipId, selectionType, photoIds, representativePhotoId } = selection;
    const photos: PhotoRecord[] = [];
    for (const id of photoIds) {
      const p = result.lodHierarchy.photoMap.get(id);
      if (p) photos.push(p);
    }
    if (photos.length === 0) return;

    const chip = result.lodHierarchy.allChips.get(chipId);
    const fallbackChip = {
      id: chipId,
      level: 0,
      x: 0,
      y: 0,
      parentId: null,
      childIds: [],
      photoCount: photos.length,
      representativePhotoId,
      representativeLat: selection.representativeLat,
      representativeLng: selection.representativeLng,
      bounds: {
        minLat: selection.representativeLat,
        maxLat: selection.representativeLat,
        minLng: selection.representativeLng,
        maxLng: selection.representativeLng,
      },
    };

    const geoNode = createGeoNodeFromChip(chip ?? fallbackChip, photos);
    handleGeoOpen(geoNode);

    if (selectionType === 'single-photo') {
      const targetPhoto = result.lodHierarchy.photoMap.get(representativePhotoId) ?? photos[0];
      if (targetPhoto) {
        handlePhotoSelect(targetPhoto, geoNode, 'photo-map');
      }
    }
  };

  const handleGeoClose = () => {
    setPhotoError(null);
    closePhotoModal();
    setCurrentGeoNode(null);
    viewer?.closeGeoNode();
  };

  const availablePhotos = currentGeoNode ? currentGeoNode.photos : (result?.records ?? []);

  const capacities: JourneyPhotosCapacities = {
    scene: viewer?.scene ?? null,
    photo: currentPhoto,
    geoNode: currentGeoNode,
    onDaySelect: () => {},
    onGeoOpen: handleGeoOpen,
    onGeoClose: handleGeoClose,
    onPhotoSelect: handlePhotoSelect,
    onLoaded: (journey) => {
      onJourneyReload();
      handleGeoClose();
      setCurrentPhoto(null);
      setResult(journey);
    },
  };

  return {
    currentGeoNode,
    result,
    availablePhotos,
    handleGeoOpen,
    handleGeoClose,
    handleGeoOpenByKey,
    handlePhotoChipSelect,
    capacities,
  };
}

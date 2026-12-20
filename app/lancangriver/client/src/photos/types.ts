import { type Scene } from 'three';
import type { PhotoChipHierarchy } from './chips';

export * from './chips';

export type PhotoMediaType = 'photo' | 'video';

export type PhotoRecord = {
  id: string;
  filePath: string;
  mediaType?: PhotoMediaType;
  lat: number;
  lng: number;
  takenAt: string | null;
  captureTimeLocal?: string | null;
  captureDateTimeLocal?: string | null;
  captureOffset?: string | null;
};

export type RawPhotoRecord = {
  id?: string;
  filePath?: string;
  mediaType?: PhotoMediaType;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
  takenAt?: string | null;
  captureTimeLocal?: string | null;
  captureDateTimeLocal?: string | null;
  captureOffset?: string | null;
};

export type JourneyDayNode = {
  dayKey: string;
  displayLabel: string;
  photoCount: number;
  representativeLat: number;
  representativeLng: number;
  placeChips: string[];
  photoIds: string[];
  photos: PhotoRecord[];
};

export type JourneyChipNode = {
  chipKey: string;
  photos: PhotoRecord[];
};

export type JourneyGeoNode = {
  chipKey: string;
  displayLabel: string;
  photoCount: number;
  representativeLat: number;
  representativeLng: number;
  photoIds: string[];
  photos: PhotoRecord[];
  bydate: Array<{ key: string; date: Date; photos: PhotoRecord[] }>;
};

type JourneyBuildResultBucket = Map<string, PhotoRecord[]>;

export type JourneyBuildResult = {
  days: JourneyDayNode[];
  geoNodes: JourneyGeoNode[];
  chipNodes: JourneyChipNode[];
  buckets: JourneyBuildResultBucket;
  geoBuckets: JourneyBuildResultBucket;
  records: PhotoRecord[];
  skippedInvalidCoordinateCount: number;
  lodHierarchy?: PhotoChipHierarchy;
};

export interface JourneyPhotosCapacities {
  scene: Scene;
  geoNode?: JourneyGeoNode;
  photo?: PhotoRecord;
  onDaySelect: (day: JourneyDayNode) => void;
  onGeoOpen: (geoNode: JourneyGeoNode) => void;
  onGeoClose: (geoNode: JourneyGeoNode) => void;
  onPhotoSelect: (photo: PhotoRecord, geoNode: JourneyGeoNode) => void;
  onLoaded: (journey: JourneyBuildResult) => void;
  onMotionsToggle?: (visible: boolean, journey: JourneyBuildResult) => void;
}

import {
  DownloadIcon,
  EnterFullScreenIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  ImageIcon,
  SunIcon,
  TargetIcon,
} from '@radix-ui/react-icons';
import type { ReactNode } from 'react';
import { IconButton, Tooltip } from '@/_components';
import type { JourneyBuildResult, PhotoChipSelection, PhotoMediaType } from '@/photos/types';
import { LoadFlatMap } from './_map';
import { OsmJobsCreate } from './_osm';
import type { PhotoviewViewer } from '../viewer/_viewer';

type Props = {
  hidden?: boolean;
  children?: ReactNode;
  viewer: PhotoviewViewer | null;
  photoState: { selected: boolean; requested: boolean; visible: boolean };
  selectedMediaType: PhotoMediaType | null;
  isLocating: boolean;
  photoCount: number;
  hasCurrentGeoNode: boolean;
  isPrinting: boolean;
  disabled: boolean;
  currentTimeSunlight: boolean;
  sunlightClock: { label: string; instant: string; timeZone: string } | null;
  result: JourneyBuildResult | null;
  onCurrentGeo: () => void;
  onToggleCurrentTimeSunlight: () => void;
  onOpenPhotoModal: () => void;
  onPrint: () => void;
  onGeoOpenByKey: (key: string) => void;
  onPhotoChipSelect: (selection: PhotoChipSelection) => void;
};

export function PhotoActions({
  hidden = false,
  children,
  viewer,
  photoState,
  selectedMediaType,
  isLocating,
  photoCount,
  hasCurrentGeoNode,
  isPrinting,
  disabled,
  currentTimeSunlight,
  sunlightClock,
  result,
  onCurrentGeo,
  onToggleCurrentTimeSunlight,
  onOpenPhotoModal,
  onPrint,
  onGeoOpenByKey,
  onPhotoChipSelect,
}: Props) {
  const selectedMediaLabel = selectedMediaType === 'video' ? 'video' : 'photo';
  return (
    <div
      role="group"
      aria-label="Photo view actions"
      className={
        hidden
          ? 'hidden'
          : 'fixed left-4 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-3'
      }
    >
      {!hidden && (
        <>
          <Tooltip label={isLocating ? 'Locating...' : 'Current location'} side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label={isLocating ? 'Locating...' : 'Current location'}
                disabled={disabled || !viewer || isLocating}
                onClick={onCurrentGeo}
              >
                <TargetIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <span className="relative inline-flex">
            <Tooltip
              label={
                currentTimeSunlight
                  ? 'Reset sunlight to default'
                  : 'Use current local-time sunlight'
              }
              side="right"
            >
              <span className="inline-flex">
                <IconButton
                  size="lg"
                  aria-label="Current local-time sunlight"
                  aria-pressed={currentTimeSunlight}
                  variant={currentTimeSunlight ? 'selected' : 'default'}
                  disabled={disabled || !viewer}
                  onClick={onToggleCurrentTimeSunlight}
                >
                  <SunIcon className="size-5" aria-hidden="true" />
                </IconButton>
              </span>
            </Tooltip>
            {currentTimeSunlight && sunlightClock && (
              <time
                dateTime={sunlightClock.instant}
                aria-label={`Current local time in ${sunlightClock.timeZone}: ${sunlightClock.label}`}
                className="pointer-events-none absolute left-1/2 top-full -mt-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-jade-panel/95 px-0.5 text-[9px] leading-3 tabular-nums text-jade-text shadow"
              >
                {sunlightClock.label}
              </time>
            )}
          </span>
          <Tooltip
            label={
              photoState.requested ? `Hide ${selectedMediaLabel}` : `Show ${selectedMediaLabel}`
            }
            side="right"
          >
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label={`${selectedMediaLabel[0].toUpperCase()}${selectedMediaLabel.slice(1)} visibility`}
                aria-pressed={photoState.requested}
                variant={photoState.requested ? 'selected' : 'default'}
                disabled={disabled || !viewer || !photoState.selected}
                onClick={() => {
                  if (photoState.requested) viewer?.photosManager.hidePhoto();
                  else void viewer?.photosManager.showPhoto();
                }}
              >
                {photoState.requested ? (
                  <EyeOpenIcon className="size-5" aria-hidden="true" />
                ) : (
                  <EyeClosedIcon className="size-5" aria-hidden="true" />
                )}
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip label={`Focus ${selectedMediaLabel}`} side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label={`Focus ${selectedMediaLabel}`}
                disabled={disabled || !viewer || !photoState.visible}
                onClick={() => viewer?.focusPhoto()}
              >
                <EnterFullScreenIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip
            label={
              photoCount > 0
                ? `View Original Photo (${photoCount}) — ${hasCurrentGeoNode ? 'Selected chip' : 'All loaded photos'}`
                : 'View Original Photo — No photos available'
            }
            side="right"
          >
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="View Original Photo"
                disabled={disabled || photoCount === 0}
                onClick={onOpenPhotoModal}
              >
                <ImageIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip label="Export A2 PNG" side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="Export A2 PNG"
                disabled={disabled || !viewer || isPrinting}
                onClick={onPrint}
              >
                <DownloadIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
        </>
      )}
      {children}
      {!hidden && result && (
        <LoadFlatMap
          disabled={disabled}
          data={result}
          onChipKeySelect={onGeoOpenByKey}
          onPhotoChipSelect={onPhotoChipSelect}
        />
      )}
      {!hidden && viewer && <OsmJobsCreate viewer={viewer} disabled={disabled} />}
    </div>
  );
}

import * as THREE from 'three';
import { memo, useEffect, useRef, useState } from 'react';
import { Crosshair2Icon } from '@radix-ui/react-icons';
import { ChildWindow } from '@/_components/Window';
import { IconButton } from '@/_components/Button';
import { Tooltip } from '@/_components/Tooltip';
import type { JourneyBuildResult, PhotoChipSelection } from '@/photos/types';
import { LatLng } from '../terrain/_tile';

type Props = {
  disabled?: boolean;
  data: JourneyBuildResult;
  onChipKeySelect?: (key: string) => void;
  onPhotoChipSelect?: (selection: PhotoChipSelection) => void;
};

export const LoadFlatMap = memo(({ data, onChipKeySelect, onPhotoChipSelect, disabled = false }: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const sendPhotosData = () => {
      if (!iframeRef.current?.contentWindow) {
        return;
      }

      const revision = data.lodHierarchy?.revision ?? 'rev-default';
      iframeRef.current.contentWindow.postMessage(
        {
          type: 'photos-load',
          data,
          revision,
        },
        window.location.origin,
      );
    };

    const timer = window.setTimeout(sendPhotosData, 150);

    const handleMsg = (event: MessageEvent) => {
      const type = event.data?.type;
      if (type === 'photos-map-ready') {
        sendPhotosData();
      } else if (type === 'photo-chip-select') {
        onPhotoChipSelect?.(event.data);
      } else if (type === 'chip-select') {
        const chipKey = event.data?.data;
        if (chipKey) {
          onChipKeySelect?.(chipKey);
        }
      }
    };

    window.addEventListener('message', handleMsg);

    return () => {
      window.removeEventListener('message', handleMsg);
      window.clearTimeout(timer);
    };
  }, [isOpen, data, onChipKeySelect, onPhotoChipSelect]);

  return (
    <>
      <Tooltip label="Open photo overview map" side="right">
        <IconButton disabled={disabled} size="lg" aria-label="Open photo overview map" onClick={() => setIsOpen(true)}>
          <MapIcon />
        </IconButton>
      </Tooltip>

      {isOpen && (
        <ChildWindow.Modal onClose={setIsOpen}>
          <ChildWindow
            iframeElementRef={iframeRef}
            title="Photo overview map"
            winRole="photo overview map"
            pageUrl="/photos-on-map"
            onOpenStateChange={setIsOpen}
          />
        </ChildWindow.Modal>
      )}
    </>
  );
});

export const LoadLatlngSyncMap = memo(
  ({
    controls,
    latlngReader,
    disabled = false,
  }: {
    latlngReader: (mouse: THREE.Vector2) => LatLng | null;
    controls: THREE.Controls;
    disabled?: boolean;
  }) => {
    const [isOpen, setIsOpen] = useState(false);
    const iframeRef = useRef<HTMLIFrameElement>(null);

    useEffect(() => {
      const domElement = controls.domElement;

      const click = (event: Event) => {
        if (!(event instanceof MouseEvent)) return;
        const clientWidth = domElement.clientWidth;
        const clientHeight = domElement.clientHeight;

        const mouse = new THREE.Vector2();
        const u = event.offsetX / clientWidth;
        const t = 1 - event.offsetY / clientHeight;

        mouse.set(-1 + 2 * u, -1 + 2 * t);
        const latlng = latlngReader(mouse);
        if (!latlng) return;
        const locate = iframeRef.current?.contentWindow['__setLatlng__'];
        if (!locate) return;
        locate(latlng.lat, latlng.lng);
      };

      domElement.addEventListener('click', click);

      return () => {
        domElement.removeEventListener('click', click);
      };
    }, [controls, latlngReader]);

    return (
      <>
        <Tooltip label="Open terrain location map">
          <IconButton disabled={disabled} size="lg" aria-label="Open terrain location map" onClick={() => setIsOpen(true)}>
            <Crosshair2Icon className="size-5" aria-hidden="true" />
          </IconButton>
        </Tooltip>
        {isOpen && (
          <div className=" fixed left-4 top-4 w-96 h-96">
            <ChildWindow
              iframeElementRef={iframeRef}
              title="Terrain location map"
              winRole="terrain location map"
              border
              pageUrl="/static-leaflet-map?zoom=14"
              onOpenStateChange={setIsOpen}
            />
          </div>
        )}
      </>
    );
  },
);

const MapIcon = () => {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3.5 6.5 5.5-2.5 6 2.5 5.5-2.5v11L15 17.5 9 15l-5.5 2.5z" />
      <path d="M9 4v11m6-8.5v11" />
      <path
        d="M12 13.5s3.5-3.25 3.5-5.75a3.5 3.5 0 1 0-7 0c0 2.5 3.5 5.75 3.5 5.75Z"
        fill="var(--jade-panel)"
      />
      <circle cx="12" cy="7.75" r="1.1" />
    </svg>
  );
};

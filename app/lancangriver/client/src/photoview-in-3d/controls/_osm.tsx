import { useState } from 'react';
import { CardStackPlusIcon } from '@radix-ui/react-icons';
import { ChildWindow } from '@/_components/Window';
import { IconButton } from '@/_components/Button';
import { Tooltip } from '@/_components/Tooltip';
import type { PhotoviewViewer } from '../viewer/_viewer';

type Props = {
  viewer?: PhotoviewViewer | null;
  disabled?: boolean;
};

export const OsmJobsCreate = ({ viewer, disabled = false }: Props) => {
  const [isOpen, setIsOpen] = useState(false);

  const getPageUrl = () => {
    const bbox = viewer?.tileGrid?.bbox;
    if (bbox && typeof bbox.west === 'number') {
      const { west, south, east, north } = bbox;
      return `/jobs-create?bbox=${west},${south},${east},${north}`;
    }
    return '/jobs-create';
  };

  return (
    <>
      <Tooltip label="Create OSM Job" side="right">
        <IconButton disabled={disabled} size="lg" aria-label="Create OSM Job" onClick={() => setIsOpen(true)}>
          <CardStackPlusIcon className="size-5" aria-hidden="true" />
        </IconButton>
      </Tooltip>

      {isOpen && (
        <ChildWindow.Modal onClose={setIsOpen}>
          <ChildWindow
            title="Create OSM Job"
            winRole="OSM Job Creation"
            pageUrl={getPageUrl()}
            onOpenStateChange={setIsOpen}
          />
        </ChildWindow.Modal>
      )}
    </>
  );
};

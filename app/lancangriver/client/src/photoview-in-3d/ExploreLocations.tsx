import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { EXPLORE_LOCATIONS, type ExploreLocation } from './_exploreLocations';
import type { LatLng } from './terrain/_tile';

type Props = {
  hidden: boolean;
  disabled: boolean;
  onSelect: (location: ExploreLocation) => void;
  timelineRef: RefObject<HTMLDivElement | null>;
};

function locationKey({ lat, lng }: LatLng): string {
  return `${lat}, ${lng}`;
}

export function ExploreLocations({ hidden, disabled, onSelect, timelineRef }: Props) {
  const navRef = useRef<HTMLElement>(null);
  const [placement, setPlacement] = useState({ top: 16, center: 0, maxHeight: 0 });

  useLayoutEffect(() => {
    const nav = navRef.current;
    const timeline = timelineRef.current;
    if (!nav || !timeline || hidden) return;
    const update = () => {
      const navWidth = nav.getBoundingClientRect().width;
      const timelineBox = timeline.getBoundingClientRect();
      const centeredLeft = (window.innerWidth - navWidth) / 2;
      const overlaps =
        centeredLeft < timelineBox.right + 8 && centeredLeft + navWidth > timelineBox.left - 8;
      const fitsBeside = overlaps && timelineBox.left - navWidth - 8 >= 80;
      const center = fitsBeside ? timelineBox.left - 8 - navWidth / 2 : window.innerWidth / 2;
      const top =
        overlaps && !fitsBeside ? Math.min(timelineBox.bottom + 8, window.innerHeight - 112) : 16;
      const maxHeight = Math.max(
        40,
        Math.min(window.innerHeight * 0.2, window.innerHeight - top - 72),
      );
      setPlacement((previous) =>
        previous.top === top && previous.center === center && previous.maxHeight === maxHeight
          ? previous
          : { top, center, maxHeight },
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    observer.observe(timeline);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [hidden, timelineRef]);

  return (
    <nav
      ref={navRef}
      aria-label="Explore locations"
      hidden={hidden}
      style={{
        top: placement.top,
        left: placement.center || '50%',
        maxHeight: placement.maxHeight || '20dvh',
      }}
      className="fixed text-xs left-1/2 z-20 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap justify-center gap-2 overflow-y-auto p-1"
    >
      {EXPLORE_LOCATIONS.map((location) => (
        <button
          key={locationKey(location)}
          disabled={disabled}
          onClick={() => onSelect(location)}
          className="max-w-full text-white underline cursor-pointer wrap-break-word"
        >
          {location.label}
        </button>
      ))}
    </nav>
  );
}

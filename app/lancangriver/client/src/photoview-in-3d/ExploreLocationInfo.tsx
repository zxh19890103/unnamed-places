import { useId } from 'react';
import type { ExploreLocation } from './_exploreLocations';

export function ExploreLocationInfo({ location }: { location: ExploreLocation }) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      aria-live="polite"
      aria-atomic="true"
      tabIndex={0}
      className="pointer-events-auto min-h-0 overflow-y-auto overscroll-contain rounded-2xl border border-jade-border-soft bg-jade-panel/90 p-5 text-jade-text shadow-xl backdrop-blur-md wrap-break-word focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jade-river"
    >
      <div aria-hidden="true" className="mb-3 flex items-center gap-2">
        <span className="h-px w-6 bg-jade-river" />
        <span className="text-xs font-medium tracking-[0.2em] text-jade-river uppercase">
          Explore
        </span>
      </div>
      <h2 id={titleId} className="mb-2 text-lg font-semibold leading-snug">
        {location.label}
      </h2>
      <p className="text-sm leading-relaxed text-jade-text-muted">{location.description}</p>
    </section>
  );
}

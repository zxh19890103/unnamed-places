import * as RadixPopover from '@radix-ui/react-popover';
import { CheckIcon } from '@radix-ui/react-icons';
import { Popover } from '@/_components';
import { EXPLORE_LOCATIONS, type ExploreLocation } from './_exploreLocations';

type Props = {
  disabled: boolean;
  selectedLocation: ExploreLocation | null;
  onSelect: (location: ExploreLocation) => void;
};

export function ExploreLocations({ disabled, selectedLocation, onSelect }: Props) {
  return (
    <Popover
      title="Explore locations"
      side="top"
      align="center"
      width={240}
      content={
        <nav aria-label="Explore locations" className="max-h-[min(50dvh,24rem)] overflow-y-auto">
          <ul>
            {EXPLORE_LOCATIONS.map((location) => {
              const selected =
                selectedLocation?.lat === location.lat && selectedLocation.lng === location.lng;
              return (
                <li key={`${location.lat},${location.lng}`}>
                  <RadixPopover.Close asChild>
                    <button
                      type="button"
                      aria-current={selected ? 'location' : undefined}
                      onClick={() => onSelect(location)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-jade-text focus-visible:outline-2 focus-visible:outline-jade-river ${
                        selected ? 'bg-jade-river-soft font-semibold' : 'hover:bg-jade-control'
                      }`}
                    >
                      {location.label}
                      {selected && <CheckIcon className="size-4 shrink-0 text-jade-river" aria-hidden="true" />}
                    </button>
                  </RadixPopover.Close>
                </li>
              );
            })}
          </ul>
        </nav>
      }
    >
      <button
        type="button"
        disabled={disabled}
        aria-label="Explore locations"
        className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-jade-text transition-colors hover:bg-jade-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jade-river disabled:cursor-not-allowed disabled:opacity-40"
      >
        <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 19 10 5l7 14H3Zm10.5-7 2.5-5 5 12h-4" />
          <path d="m7.5 10 2.5 2 2.5-2" />
        </svg>
      </button>
    </Popover>
  );
}

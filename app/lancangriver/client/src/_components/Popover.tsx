import { useId, type ReactElement, type ReactNode } from 'react';
import * as RadixPopover from '@radix-ui/react-popover';
import { Cross1Icon, InfoCircledIcon } from '@radix-ui/react-icons';
import { IconButton } from './Button';
import { Tooltip } from './Tooltip';
import type { ComponentStoryBook } from './_types';

type Props = {
  title: string;
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  width?: number;
};

export function Popover({
  title,
  content,
  children,
  side = 'bottom',
  align = 'start',
  width = 320,
}: Props) {
  const titleId = useId();

  return (
    <RadixPopover.Root>
      <Tooltip label={title}>
        <RadixPopover.Trigger asChild>{children}</RadixPopover.Trigger>
      </Tooltip>
      <RadixPopover.Portal>
        <RadixPopover.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby={titleId}
          style={{ width }}
          className="z-2000 max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-jade-border bg-jade-panel p-3 font-suse-mono text-xs text-jade-text shadow-lg shadow-jade-text/10 outline-none"
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id={titleId} className="font-semibold font-share-tech-mono uppercase">
              {title}
            </h3>
            <Tooltip label="Close popup">
              <RadixPopover.Close
                aria-label="Close popup"
                className="flex rounded-full size-8 shrink-0 cursor-pointer items-center justify-center bg-transparent text-jade-error hover:bg-jade-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jade-error"
              >
                <Cross1Icon aria-hidden="true" />
              </RadixPopover.Close>
            </Tooltip>
          </div>
          <div className="space-y-2 leading-relaxed">{content}</div>
          <RadixPopover.Arrow className="fill-jade-panel" />
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

Popover.__storybook = (): ComponentStoryBook<Props> => [
  {
    description: 'Instructions that do not permanently occupy valuable map real estate.',
    props: {
      title: 'Map guide',
      content: <p>Click a photo marker to select it. The map would prefer fewer sticky notes.</p>,
      children: (
        <IconButton size="xs" variant="secondary" aria-label="Map guide">
          <InfoCircledIcon aria-hidden="true" />
        </IconButton>
      ),
    },
  },
];

import { useRef, type ReactNode } from 'react';
import { ChevronDownIcon } from '@radix-ui/react-icons';
import clsx from 'clsx';

type Page = 'home' | 'photos' | 'jobs' | 'jobs-create' | 'settings' | 'about';

const paths: Record<Page, { route: string; file: string }> = {
  home: { route: '/', file: 'index.html' },
  photos: { route: '/photoview-in-3d', file: 'src/photoview-in-3d/index.html' },
  jobs: { route: '/jobs', file: 'src/jobs/index.html' },
  'jobs-create': { route: '/jobs-create', file: 'src/jobs-create/index.html' },
  settings: { route: '/photo-settings', file: 'src/photo-settings/index.html' },
  about: { route: '/about', file: 'src/about/index.html' },
};

function pageUrl(page: Page, currentPage: Page) {
  if (window.location.protocol !== 'file:') return paths[page].route;
  const root = new URL(currentPage === 'home' ? './' : '../../', window.location.href);
  return new URL(paths[page].file, root).href;
}

export function DesktopNavigation({ page, children }: { page: Page; children: ReactNode }) {
  const jobsRef = useRef<HTMLDetailsElement>(null);

  if (!window.electronPhotos || window.parent !== window) return <>{children}</>;

  const linkClass =
    'block rounded-md px-3 py-2 text-sm font-medium hover:bg-jade-control focus-visible:outline-2 focus-visible:outline-jade-river';
  const link = (target: Page, label: string) => (
    <a
      href={pageUrl(target, page)}
      aria-current={page === target ? 'page' : undefined}
      className={clsx(linkClass, page === target && 'bg-jade-control text-jade-river')}
    >
      {label}
    </a>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      <nav
        aria-label="Main navigation"
        className="relative z-50 flex shrink-0 flex-wrap items-center gap-1 border-b border-jade-border-soft bg-jade-panel px-2 py-1 font-share-tech-mono text-jade-text"
      >
        {link('home', 'Home')}
        {link('photos', 'Photos')}
        <details
          ref={jobsRef}
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              event.currentTarget.open = false;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && jobsRef.current?.open) {
              jobsRef.current.open = false;
              jobsRef.current.querySelector('summary')?.focus();
            }
          }}
        >
          <summary
            className={clsx(
              linkClass,
              'flex cursor-pointer list-none items-center gap-1',
              (page === 'jobs' || page === 'jobs-create') && 'bg-jade-control text-jade-river',
            )}
          >
            Jobs <ChevronDownIcon aria-hidden="true" />
          </summary>
          <div className="absolute left-0 top-full min-w-40 rounded-md border border-jade-border-soft bg-jade-panel p-1 shadow-lg">
            {link('jobs', 'Jobs')}
            {link('jobs-create', 'Create Jobs')}
          </div>
        </details>
        {link('settings', 'Settings')}
        {link('about', 'About')}
      </nav>
      <div
        className="desktop-page relative min-h-0 flex-1 overflow-auto"
        style={{ transform: 'translateZ(0)' }}
      >
        {children}
      </div>
    </div>
  );
}

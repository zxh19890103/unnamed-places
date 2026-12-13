import type { ReactNode } from 'react';

export function DesktopNavigation({ children }: { children: ReactNode }) {
  if (!window.electronPhotos || window.parent !== window) return <>{children}</>;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      <div
        className="desktop-page relative min-h-0 flex-1 overflow-auto"
        style={{ transform: 'translateZ(0)' }}
      >
        {children}
      </div>
    </div>
  );
}

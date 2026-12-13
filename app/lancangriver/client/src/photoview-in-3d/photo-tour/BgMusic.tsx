import { useEffect, useRef, useState } from 'react';
import type { MusicSource } from '@/photos/music';

type MusicPlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
  getIframe: () => HTMLIFrameElement;
};

type YouTubeApi = {
  Player: new (element: HTMLElement, options: {
    videoId?: string;
    width: number;
    height: number;
    playerVars: { origin: string; playsinline: number; autoplay: number; listType?: 'playlist'; list?: string };
    events: {
      onReady: () => void;
      onError: (event: { data: number }) => void;
      onAutoplayBlocked: () => void;
      onStateChange: (event: { data: number; target: MusicPlayer }) => void;
    };
  }) => MusicPlayer;
};

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubeApi> | null = null;

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const previousReady = window.onYouTubeIframeAPIReady;
    const cleanup = () => {
      window.clearTimeout(timeout);
      script.removeEventListener('error', failed);
      if (window.onYouTubeIframeAPIReady === ready) {
        window.onYouTubeIframeAPIReady = previousReady;
      }
    };
    const failed = () => {
      cleanup();
      script.remove();
      apiPromise = null;
      reject(new Error('Could not load the YouTube music player.'));
    };
    const ready = () => {
      cleanup();
      if (window.YT?.Player) resolve(window.YT);
      else {
        apiPromise = null;
        reject(new Error('The YouTube music player API is unavailable.'));
      }
      previousReady?.();
    };
    const timeout = window.setTimeout(failed, 30_000);
    window.onYouTubeIframeAPIReady = ready;
    script.addEventListener('error', failed, { once: true });
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return apiPromise;
}

export function TourBgMusicPlay({ source, playing }: { source: MusicSource; playing: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<MusicPlayer | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setReady(false);
    setError(null);
    setAutoplayBlocked(false);
    let cancelled = false;
    let failed = false;
    const fail = (reason: unknown) => {
      if (cancelled || failed) return;
      failed = true;
      window.clearTimeout(timeout);
      playerRef.current?.destroy();
      playerRef.current = null;
      console.error('Photo Journey background music failed:', reason);
      setError('Background music unavailable. Check the source in Photo Settings, then exit and start another journey to retry.');
    };
    const timeout = window.setTimeout(() => fail(new Error('The music player timed out.')), 30_000);
    void loadYouTubeApi().then((api) => {
      if (cancelled || failed) return;
      const mount = document.createElement('div');
      host.appendChild(mount);
      const player = new api.Player(mount, {
        ...(source.kind === 'video' ? { videoId: source.id } : {}),
        width: 240,
        height: 200,
        playerVars: {
          origin: window.location.origin, playsinline: 1, autoplay: 0,
          ...(source.kind === 'playlist' ? { listType: 'playlist' as const, list: source.id } : {}),
        },
        events: {
          onReady: () => {
            if (cancelled || failed) return;
            window.clearTimeout(timeout);
            setReady(true);
          },
          onError: ({ data }) => fail(new Error(`YouTube player error ${data}.`)),
          onAutoplayBlocked: () => {
            if (!cancelled && !failed) setAutoplayBlocked(true);
          },
          onStateChange: ({ data, target }) => {
            if (cancelled || failed || data !== 1) return;
            if (!playingRef.current) target.pauseVideo();
            else setAutoplayBlocked(false);
          },
        },
      });
      playerRef.current = player;
      player.getIframe().title = 'Photo Journey background music';
    }).catch(fail);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      playerRef.current?.destroy();
      playerRef.current = null;
      host.replaceChildren();
    };
  }, [source]);

  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player) return;
    if (playing) player.playVideo();
    else player.pauseVideo();
  }, [playing, ready]);

  return (
    <section aria-label="Journey background music" className="space-y-2 text-xs">
      <h3 className="text-jade-text-muted">Background music</h3>
      <div className="overflow-x-auto rounded-xl">
        <div ref={hostRef} className="min-w-[200px] [&_iframe]:w-full" />
      </div>
      {error ? (
        <p role="alert" className="text-jade-error">
          {error}
        </p>
      ) : !ready ? (
        <p role="status">Loading background music...</p>
      ) : autoplayBlocked ? (
        <p role="status">
          Music autoplay was blocked. Press Play in the YouTube player to enable sound.
        </p>
      ) : null}
    </section>
  );
}

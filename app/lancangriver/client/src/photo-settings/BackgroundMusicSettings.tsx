import { useEffect, useState } from 'react';
import { Button } from '@/_components';
import {
  DEFAULT_MUSIC_SOURCE,
  formatMusicSource,
  parseMusicSource,
  readMusicPreferences,
  saveMusicPreferences,
  subscribeMusicPreferences,
  type MusicPreferences,
} from '@/photos/music';

type FormState = {
  saved: MusicPreferences | null;
  draft: string;
  error: string | null;
  message: string | null;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Background music settings could not be updated.';
}

export function BackgroundMusicSettings() {
  const [form, setForm] = useState<FormState>({ saved: null, draft: '', error: null, message: null });
  const dirty = form.draft !== (form.saved ? formatMusicSource(form.saved.source) : '');

  useEffect(() => {
    const sync = () => {
      try {
        const next = readMusicPreferences();
        setForm((current) => {
          if (current.saved?.revision === next.revision && !current.error) return current;
          const clean = current.draft === (current.saved ? formatMusicSource(current.saved.source) : '');
          return {
            saved: next,
            draft: clean ? formatMusicSource(next.source) : current.draft,
            error: clean ? null : current.error,
            message: null,
          };
        });
      } catch (error) {
        setForm((current) => ({ ...current, error: errorMessage(error), message: null }));
      }
    };
    sync();
    return subscribeMusicPreferences(sync);
  }, []);

  const cancel = () => {
    try {
      const saved = readMusicPreferences();
      setForm({ saved, draft: formatMusicSource(saved.source), error: null, message: null });
    } catch (error) {
      setForm((current) => ({ ...current, error: errorMessage(error), message: null }));
    }
  };

  return (
    <section aria-labelledby="background-music-title" className="mt-8 border-t border-jade-border py-6">
      <h2 id="background-music-title" className="mb-3 text-base font-semibold">Background music</h2>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            const saved = saveMusicPreferences(parseMusicSource(form.draft));
            setForm({
              saved, draft: formatMusicSource(saved.source), error: null,
              message: 'Music saved. Exit and start another journey to use it.',
            });
          } catch (error) {
            setForm((current) => ({ ...current, error: errorMessage(error), message: null }));
          }
        }}
      >
        <div className="space-y-2">
          <label htmlFor="journey-music-source" className="block text-sm">YouTube video or playlist</label>
          <input
            id="journey-music-source"
            type="text"
            value={form.draft}
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={!!form.error}
            aria-describedby={`journey-music-help${form.error ? ' journey-music-error' : ''}`}
            onChange={(event) => {
              const draft = event.currentTarget.value;
              setForm((current) => ({ ...current, draft, error: null, message: null }));
            }}
            className="w-full min-w-0 rounded-lg border border-jade-border bg-jade-panel px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-jade-river"
          />
          <div id="journey-music-help" className="space-y-1 text-xs text-jade-text-muted">
            <p>Enter a video ID or an HTTPS YouTube watch, short link, Shorts, embed, or playlist URL.</p>
            <p>A link containing list= selects the playlist from its beginning, ignoring video and time offsets.</p>
            <p>Changes apply after exiting and starting another journey, not on Pause/Resume, Restart, or Replay.</p>
            <p>Saving checks the link format only. Private or unavailable content might not play.</p>
          </div>
        </div>
        {form.error && <p id="journey-music-error" role="alert" className="text-sm text-jade-error">{form.error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => setForm((current) => ({
              ...current, draft: formatMusicSource(DEFAULT_MUSIC_SOURCE), error: null, message: null,
            }))}
          >
            Restore default
          </Button>
          <Button disabled={!dirty && !form.error} onClick={cancel}>Cancel</Button>
          <Button type="submit" variant="primary">Save music</Button>
        </div>
        <p role="status" aria-live="polite" className="text-sm text-jade-text-muted">
          {dirty ? 'Unsaved music changes' : form.message}
        </p>
      </form>
    </section>
  );
}

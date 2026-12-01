import { CameraIcon, GlobeIcon, LayersIcon } from '@radix-ui/react-icons';
import landscapeUrl from './landscape.png';

const features = [
  {
    icon: GlobeIcon,
    title: 'Explore a living landscape',
    description:
      'Travel from a globe to a closer view of terrain, satellite imagery, and OpenStreetMap features.',
  },
  {
    icon: CameraIcon,
    title: 'Put memories in place',
    description:
      'Bring geotagged photos into a 3D landscape. Follow your photo timeline and revisit the places behind your pictures.',
  },
  {
    icon: LayersIcon,
    title: 'Build your map coverage',
    description:
      'Create and manage OpenStreetMap ingest jobs for buildings, roads, waterways, places, and natural water.',
  },
];

export default function App() {
  return (
    <main
      className="h-screen overflow-y-auto bg-jade-foundation bg-cover bg-center bg-no-repeat px-4 py-8 text-jade-text sm:px-8 sm:py-12"
      style={{ backgroundImage: `url("${landscapeUrl}")` }}
    >
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="relative isolate overflow-hidden rounded-2xl border border-jade-border-soft bg-jade-panel/80 px-6 py-12 shadow-[0_12px_40px_rgba(24,42,54,0.06)] sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-20 -z-10 size-80 rounded-full bg-jade-river-soft/60 blur-3xl"
          />
          <div className="mb-8 inline-flex size-14 items-center justify-center rounded-2xl border border-jade-river/20 bg-jade-river-soft text-jade-river">
            <GlobeIcon aria-hidden="true" className="size-7" />
          </div>
          <p className="font-share-tech-mono text-xs font-medium uppercase tracking-[0.2em] text-jade-river">
            About the app
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Unamed Places</h1>
          <p className="mt-5 max-w-xl text-xl leading-relaxed text-jade-text">
            Every place has a story. Revisit yours.
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-jade-text-muted sm:text-base">
            A desktop space for exploring the world through terrain, maps, and the photos you took
            along the way. See familiar places from a different perspective, and discover the
            landscape around each memory.
          </p>
        </header>

        <section aria-labelledby="possibilities-heading">
          <div className="mb-5">
            <h2 id="possibilities-heading" className="text-xl font-semibold">
              A world to explore, a journey to remember
            </h2>
            <p className="mt-2 text-sm text-jade-text-muted">
              Maps, memories, and geographic detail in one workspace.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <article
                key={title}
                className="rounded-xl border border-jade-border-soft bg-jade-panel/90 p-6"
              >
                <Icon aria-hidden="true" className="mb-5 size-5 text-jade-river" />
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-jade-text-muted">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="built-with-heading"
          className="rounded-xl border border-jade-border-soft bg-jade-panel/90 p-6 sm:p-8"
        >
          <h2 id="built-with-heading" className="text-lg font-semibold">
            Built with curiosity, powered by open tools
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-jade-text-muted">
            Electron brings the workspace to your desktop. React and TypeScript shape the interface,
            Three.js renders the landscape, and Leaflet powers the flat maps. OpenStreetMap
            contributors provide the geographic features that give places their detail.
          </p>
          <div className="mt-5 flex flex-wrap gap-2" aria-label="Technologies">
            {['Electron', 'React', 'TypeScript', 'Three.js', 'Leaflet', 'OpenStreetMap'].map(
              (technology) => (
                <span
                  key={technology}
                  className="rounded-md border border-jade-border-soft bg-jade-foundation px-3 py-1 font-share-tech-mono text-xs text-jade-text-muted"
                >
                  {technology}
                </span>
              ),
            )}
          </div>
        </section>

        <footer className="flex flex-wrap justify-between gap-3 border-t border-jade-border-soft pt-5 text-xs leading-6 text-jade-text-muted">
          <p>Unamed Places &middot; An ongoing exploration.</p>
          <p>Open-source software &middot; MIT license</p>
        </footer>
      </div>
    </main>
  );
}

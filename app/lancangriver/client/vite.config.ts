import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const pagesCfg = {
  about: `./src/about`,
  portal: `./src/portal`,
  jobs: `./src/jobs`,
  flat: `./src/flat`,
  ['jobs-create']: `./src/jobs-create`,
  ['static-leaflet-map']: `./src/static-leaflet-map`,
  ['ui-design-implement']: `./src/ui-design-implement`,
  ['ui-design-storybook']: `./src/ui-design-storybook`,
  ['ui-3js-geometries-storybook']: `./src/ui-3js-geometries-storybook`,
  ['global-zoom']: `./src/(experiments)/global-zoom`,
  ['shanshui-shader']: `./src/(experiments)/shanshui-shader`,
  ['explore-controls']: `./src/(experiments)/explore-controls`,
  ['volclouds']: `./src/(experiments)/volclouds`,
  ['tile12-osm']: `./src/tile12-osm`,
  ['photoview-in-3d']: `./src/photoview-in-3d`,
  ['terrain-seams']: `./src/terrain-seams`,
  ['solar-color-tuning']: `./src/solar-color-tuning`,
  ['photos-on-map']: `./src/photos-on-map`,
  ['photo-settings']: `./src/photo-settings`,
};

const pages = new Map(
  Object.entries(pagesCfg).flatMap((page) => {
    const folder = page[1].replace(/^\./, '');
    const value = { file: folder + '/index.html', folder };
    return [
      ['/' + page[0], value],
      ['/' + page[0] + '.html', value],
      ['/' + page[0] + '/', value],
    ];
  }),
);

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    tailwindcss(),
    {
      name: 'html-route-aliases',
      transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
          const url = new URL(ctx.originalUrl, 'http://0.0.0.0:3000');
          const page = pages.get(url.pathname);
          if (page) {
            return html.replace(
              '<script type="module" src="./main.tsx"></script>',
              `<script type="module" src="${page.folder}/main.tsx"></script>`,
            );
          } else {
            return html;
          }
        },
      },
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const url = new URL(req.url, 'http://0.0.0.0:3000');
          if (pages.has(url.pathname)) {
            const page = pages.get(url.pathname);
            req.url = page.file + url.search;
          }

          next();
        });
      },
    },
  ],
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        about: fileURLToPath(new URL('./src/about/index.html', import.meta.url)),
        'photoview-in-3d': fileURLToPath(
          new URL('./src/photoview-in-3d/index.html', import.meta.url),
        ),
        'terrain-seams': fileURLToPath(new URL('./src/terrain-seams/index.html', import.meta.url)),
        volclouds: fileURLToPath(new URL('./src/(experiments)/volclouds/index.html', import.meta.url)),
        'solar-color-tuning': fileURLToPath(
          new URL('./src/solar-color-tuning/index.html', import.meta.url),
        ),
        jobs: fileURLToPath(new URL('./src/jobs/index.html', import.meta.url)),
        'jobs-create': fileURLToPath(new URL('./src/jobs-create/index.html', import.meta.url)),
        'photo-settings': fileURLToPath(
          new URL('./src/photo-settings/index.html', import.meta.url),
        ),
      },
    },
  },
});

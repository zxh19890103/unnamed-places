import type { LatLng } from './terrain/_tile';

export type ExploreLocation = LatLng & { label: string; description: string };

export const EXPLORE_LOCATIONS: readonly [ExploreLocation, ...ExploreLocation[]] = [
  {
    lat: 25.3, lng: 98.79, label: 'Gao Ligong',
    description: 'The Gaoligong Mountains rise along western Yunnan, where steep valleys and forested slopes support a rich variety of plant and animal life. Around Baihualing, mist and mountain streams give the landscape a quiet, sheltered character.',
  },
  {
    lat: 36.25583, lng: 117.1075, label: 'Mount Tai',
    description: "Rising above the plains of Shandong, Mount Tai is one of China's most celebrated sacred mountains. Stone paths, temples, and inscriptions connect its wooded slopes with a long history of pilgrimage and mountain worship.",
  },
  {
    lat: 34.30146, lng: 75.29252, label: 'Sonamarg',
    description: "Sonamarg lies in Kashmir's mountain country, where alpine meadows meet rugged peaks and the Sind River valley. Its name, often translated as Meadow of Gold, evokes the warm light that falls across this highland landscape.",
  },
  {
    lat: 30.1271, lng: 118.1652, label: 'Huangshan',
    description: 'Huangshan in southern Anhui is known for granite peaks, wind-shaped pines, and clouds that gather between its ridges. The shifting mist and steep rock faces create a landscape long associated with Chinese painting and poetry.',
  },
  {
    lat: 22.8564, lng: 106.722, label: 'Detian Waterfall',
    description: 'Detian Waterfall cascades across the China-Vietnam border amid limestone hills and lush vegetation. Broad curtains of water and the surrounding karst landscape make this river valley a striking meeting of water, rock, and forest.',
  },
  {
    lat: 22.25556, lng: 107.02306, label: 'Huashan Rock Art',
    description: "Along the Zuo River in Guangxi, Huashan's cliff faces preserve red-painted figures associated with the ancient Luoyue people. The rock art, river, and surrounding limestone hills form a distinctive cultural landscape.",
  },
  {
    lat: -50.946, lng: -72.985, label: 'Torres del Paine',
    description: 'Torres del Paine in Chilean Patagonia is known for dramatic granite towers, glacial lakes, and open grasslands. Wind, ice, and changing mountain light give this southern landscape its powerful, untamed character.',
  },
];

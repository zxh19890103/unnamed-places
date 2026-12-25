import type { LatLng } from './terrain/_tile';

export type ExploreLocation = LatLng & { label: string; description: string };

export const EXPLORE_LOCATIONS: readonly [ExploreLocation, ...ExploreLocation[]] = [
  {
    lat: 25.3, lng: 98.79, label: 'Gao Ligong',
    description: 'The Gaoligong Mountains rise along western Yunnan, where steep valleys and forested slopes support a rich variety of plant and animal life. Around Baihualing, mist and mountain streams give the landscape a quiet, sheltered character.',
  },
  {
    lat: 25.2911, lng: 98.7354, label: 'Nanzhaigongfang Pass',
    description: 'Nanzhaigongfang Pass crosses the Gaoligong Mountains between Longyang and Tengchong. The historic Baoshan-Tengchong trail climbs through forest to the high ridge, with views toward the Nujiang and Longchuanjiang valleys.',
  },
  {
    lat: 27.09833, lng: 100.175, label: 'Yulong Xueshan',
    description: 'Yulong Xueshan, also known as Jade Dragon Snow Mountain, rises above Lijiang in Yunnan. Its snow-covered peaks and glaciers form a striking mountain landscape, with Shanzidou as its highest summit.',
  },
  {
    lat: 28.43833, lng: 98.68333, label: 'Meili Snow Mountain',
    description: 'The Meili Snow Mountains rise near Deqin in northwestern Yunnan, between the Lancang and Nu rivers. Their highest peak, Kawagarbo, is sacred to Tibetan Buddhists and is the highest mountain in Yunnan.',
  },
  {
    lat: 26.08561, lng: 102.86434, label: 'Jiaozi Xueshan',
    description: 'Jiaozi Xueshan rises north of Kunming in Yunnan, with steep mountain slopes, alpine meadows, and seasonal snow and ice. Its name comes from the resemblance of its summit to a traditional sedan chair.',
  },
  {
    lat: 24.96, lng: 102.622, label: 'Kunming Xishan',
    description: 'Xishan, or Western Hills, overlooks Kunming and Dianchi Lake from the western shore. Forested slopes, dramatic ridges, and the cliffside Dragon Gate offer expansive views across the lake and the city beyond.',
  },
  {
    lat: 23.09192, lng: 102.79474, label: 'Yuanyang Rice Terraces',
    description: 'The Hani rice terraces of Yuanyang cascade down the mountains of southern Yunnan. Around Duoyishu, generations of Hani farmers have shaped the slopes into intricate fields that reflect the sky when flooded.',
  },
  {
    lat: 23.27436, lng: 99.31405, label: 'Cangyuan Cliff Paintings',
    description: 'The Cangyuan cliff paintings lie among limestone hills in Lincang, western Yunnan. Ancient red figures on the rock faces depict scenes of people and animals, preserving traces of life in this mountainous landscape.',
  },
  {
    lat: 31.06667, lng: 81.3125, label: 'Mount Kailash',
    description: 'Mount Kailash rises in the Gangdise Mountains of western Tibet, near Lake Manasarovar. Sacred to several religious traditions, its distinctive summit and surrounding high-altitude landscape draw pilgrims from across Asia.',
  },
  {
    lat: 24.785, lng: 113.21361, label: 'Nanshui Reservoir',
    description: 'Nanshui Reservoir is a long, narrow lake in Ruyuan Yao Autonomous County, Guangdong. Created by damming the Nanshui River, it provides water to the surrounding region and the city of Shaoguan.',
  },
  {
    lat: 25.8664, lng: 110.4127, label: "Mao'er Mountain",
    description: "Mao'er Mountain rises north of Guilin in Guangxi and is the highest peak in southern China. Its granite summit, forests, and mountain streams are protected within a national nature reserve.",
  },
  {
    lat: 36.25583, lng: 117.1075, label: 'Mount Tai',
    description: "Rising above the plains of Shandong, Mount Tai is one of China's most celebrated sacred mountains. Stone paths, temples, and inscriptions connect its wooded slopes with a long history of pilgrimage and mountain worship.",
  },
  {
    lat: 35.3606, lng: 138.7274, label: 'Mount Fuji',
    description: "Mount Fuji rises between Japan's Yamanashi and Shizuoka prefectures. The snow-capped volcano is Japan's highest mountain and has inspired artists and pilgrims for centuries.",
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
    lat: 36.06167, lng: -112.10779, label: 'Grand Canyon',
    description: 'The Grand Canyon in Arizona reveals vast layers of colorful rock carved over time by the Colorado River. Mather Point on the South Rim overlooks its steep cliffs, deep gorges, and distant plateaus.',
  },
  {
    lat: -50.946, lng: -72.985, label: 'Torres del Paine',
    description: 'Torres del Paine in Chilean Patagonia is known for dramatic granite towers, glacial lakes, and open grasslands. Wind, ice, and changing mountain light give this southern landscape its powerful, untamed character.',
  },
];

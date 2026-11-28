import * as L from 'leaflet';

export function createOpenStreetMapTileLayer(detectRetina = false): L.TileLayer {
  const retina = detectRetina && L.Browser.retina;
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    maxZoom: retina ? 21 : 20,
    maxNativeZoom: retina ? 18 : 19,
    detectRetina,
  });
}

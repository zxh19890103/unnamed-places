import { useEffect, useState, type RefObject } from 'react';
import * as L from 'leaflet';

export function usePhotoMapTiles(mapRef: RefObject<L.Map | null>, enabled: boolean) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const map = mapRef.current;
    setError(false);
    setLoading(false);
    if (!map || !enabled) return;

    // https://tile.openstreetmap.org/{z}/{x}/{y}.png
    // 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'

    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        'Elevation: &copy; <a href="https://www2.jpl.nasa.gov/srtm/">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
      maxZoom: L.Browser.retina ? 21 : 20,
      // Retina detection adds one to the tile URL zoom.
      maxNativeZoom: L.Browser.retina ? 16 : 17,
      detectRetina: false,
    });
    const onLoading = () => {
      setLoading(true);
      setError(false);
    };
    const onLoad = () => setLoading(false);
    const onError = (event: L.TileErrorEvent) => {
      console.warn('Failed to load photo map OpenTopoMap tile:', event.error);
      setError(true);
    };
    tiles.on('loading', onLoading);
    tiles.on('load', onLoad);
    tiles.on('tileerror', onError);
    tiles.addTo(map);
    return () => {
      tiles.off('loading', onLoading);
      tiles.off('load', onLoad);
      tiles.off('tileerror', onError);
      tiles.remove();
    };
  }, [mapRef, enabled]);

  return { loading, error };
}

# Original-photo modal and collection snapshots

On `/photoview-in-3d`, **View Original Photo** browses the selected chip's photos
or, when no chip is selected, all loaded `records` from the existing geotagged-photo
source. It does not fetch additional records or scan ungeotagged images. The
button's count and tooltip reflect the collection; it is disabled until that
collection has photos. An empty selected chip never falls back to all records.

Opening snapshots the collection so later chip or source changes do not replace
the modal's photos. Chip mode keeps its existing initial photo; all-records mode
starts at the earliest valid capture time, or the first record if every time is
unavailable. Opening, browsing, and closing the modal do not change the 3D scene's
selection or position. Closing releases the snapshot.

## Related guides

- [Photo modal map](./photo-map.md)
- [Modal journey panel](./modal-journey.md)
- [Filmstrip and timeline](./filmstrip-timeline.md)
- [Client README](../../README.md)

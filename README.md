# TreeMap

TreeMap is a full-screen interactive map showing the positions of trees mapped
in OpenStreetMap. Pan and zoom the map to explore tree locations around the
world. It opens near Zurich, where community-mapped tree points make a useful
starting view.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`; run the focused data tests with
`npm test`.

## Data and map services

- The basemap uses OpenStreetMap tiles and includes visible OpenStreetMap
  contributor attribution.
- Tree markers are OpenStreetMap nodes tagged `natural=tree`. Tree positions
  are loaded from an Overpass API for the current map viewport as you zoom in
  and pan around. Queries start at zoom level 12 and are limited to viewports
  up to 150 km²; dense tree markers are clustered until you zoom closer. Only
  node coordinates are fetched. The map uses a Swiss Overpass instance in
  Switzerland and falls back across public global instances elsewhere.
- OpenStreetMap tree coverage is volunteer-contributed and incomplete: the
  map cannot show every real-world tree, and a blank area does not mean there
  are no trees. The public Overpass and tile services have usage limits and
  may be temporarily unavailable.
- TreeMap is read-only and requires no account.

See the
[OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
and [Overpass API guidance](https://wiki.openstreetmap.org/wiki/Overpass_API)
before deploying for significant traffic. A production deployment with
substantial usage should arrange appropriate data and tile hosting.
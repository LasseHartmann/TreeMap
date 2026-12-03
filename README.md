# TreeMap

TreeMap is a responsive field guide to trees mapped by the OpenStreetMap
community. Explore a neighborhood at a time, filter trees by their mapped name
or species, and open a field note for additional details.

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
- Tree markers are OpenStreetMap nodes tagged `natural=tree`, requested from
  the public Overpass API for the current map viewport. Requests are debounced,
  cancelled when the viewport changes, limited to a neighborhood-sized area,
  and capped at 1,000 displayed trees.
- OpenStreetMap tree coverage is contributed by volunteers and is incomplete;
  an empty result does not mean that no trees are present. Shared map and
  Overpass services have usage limits and may be temporarily unavailable.
- This is a read-only explorer. TreeMap does not ask for an account or store
  your location. Location is used only if you choose the browser's
  "Locate me" control.

See the
[OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
and [Overpass API guidance](https://wiki.openstreetmap.org/wiki/Overpass_API)
before deploying for significant traffic. A production deployment with
substantial usage should arrange appropriate data and tile hosting.
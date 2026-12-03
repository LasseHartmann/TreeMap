import { useEffect, useRef } from 'react';
import L from 'leaflet';
import Supercluster from 'supercluster';
import type { Feature, Point } from 'geojson';
import type { MapBounds, TreeRecord } from '../types';

interface MapCanvasProps {
  trees: TreeRecord[];
  onViewportChange: (bounds: MapBounds, zoom: number) => void;
}

interface TreeProperties {
  tree: TreeRecord;
}

interface ClusterProperties {
  cluster: true;
  cluster_id: number;
  point_count: number;
  point_count_abbreviated: number | string;
}

type TreeFeature = Feature<Point, TreeProperties>;
type ClusterFeature = Feature<Point, ClusterProperties>;

const INITIAL_CENTER: L.LatLngExpression = [47.3769, 8.5417];
const INITIAL_ZOOM = 15;

function makeMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tree-marker-wrap',
    html: '<span class="tree-marker"></span>',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function makeClusterIcon(count: number): L.DivIcon {
  return L.divIcon({
    className: 'tree-cluster-wrap',
    html: `<span class="tree-cluster"><span>${count > 999 ? '999+' : count}</span></span>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  });
}

export function MapCanvas({
  trees,
  onViewportChange,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const renderMarkersRef = useRef<() => void>(() => {});
  const onViewportChangeRef = useRef(onViewportChange);

  onViewportChangeRef.current = onViewportChange;

  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      preferCanvas: true,
      minZoom: 2,
      maxZoom: 19,
    }).setView(INITIAL_CENTER, INITIAL_ZOOM);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const markers = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersRef.current = markers;

    const reportViewport = () => {
      const bounds = map.getBounds();
      onViewportChangeRef.current(
        {
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast(),
        },
        map.getZoom(),
      );
      renderMarkersRef.current();
    };

    const renderOnZoom = () => renderMarkersRef.current();
    map.on('moveend', reportViewport);
    map.on('zoomend', renderOnZoom);
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false, debounceMoveend: true });
    });
    resizeObserver.observe(containerRef.current);
    map.whenReady(() => {
      reportViewport();
    });

    return () => {
      resizeObserver.disconnect();
      map.off('moveend', reportViewport);
      map.off('zoomend', renderOnZoom);
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!map || !markers) return;

    const index = new Supercluster<TreeProperties, ClusterProperties>({
      radius: 48,
      maxZoom: 18,
      minPoints: 2,
    });
    const features: TreeFeature[] = trees.map((tree) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [tree.longitude, tree.latitude],
      },
      properties: { tree },
    }));
    index.load(features);

    const renderMarkers = () => {
      markers.clearLayers();
      const bounds = map.getBounds();
      const clusters = index.getClusters(
        [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()],
        Math.round(map.getZoom()),
      );

      for (const feature of clusters) {
        const [longitude, latitude] = feature.geometry.coordinates;
        if ('cluster' in feature.properties && feature.properties.cluster) {
          const cluster = feature as ClusterFeature;
          L.marker([latitude, longitude], {
            icon: makeClusterIcon(cluster.properties.point_count),
            title: `${cluster.properties.point_count} trees — zoom in to explore`,
            keyboard: true,
          })
            .on('click', () => {
              const nextZoom = index.getClusterExpansionZoom(cluster.properties.cluster_id);
              map.flyTo([latitude, longitude], nextZoom, { duration: 0.45 });
            })
            .addTo(markers);
          continue;
        }

        const tree = (feature.properties as TreeProperties).tree;
        L.marker([tree.latitude, tree.longitude], {
          icon: makeMarkerIcon(),
          keyboard: false,
          interactive: false,
        }).addTo(markers);
      }
    };

    renderMarkersRef.current = renderMarkers;
    renderMarkers();
  }, [trees]);

  return <div ref={containerRef} className="map-canvas" role="application" aria-label="Interactive map of mapped tree locations" />;
}

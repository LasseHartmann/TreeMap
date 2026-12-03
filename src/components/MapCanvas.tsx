import { useEffect, useRef } from 'react';
import L from 'leaflet';
import Supercluster from 'supercluster';
import type { Feature, Point } from 'geojson';
import type { MapBounds, TreeRecord } from '../types';

interface MapCanvasProps {
  trees: TreeRecord[];
  selectedTreeId?: string;
  focusTree?: TreeRecord;
  onSelectTree: (tree: TreeRecord) => void;
  onViewportChange: (bounds: MapBounds, zoom: number) => void;
  onMapReady: (map: L.Map) => void;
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

const INITIAL_CENTER: L.LatLngExpression = [51.5072, -0.1276];
const INITIAL_ZOOM = 13;

function makeMarkerIcon(selected: boolean): L.DivIcon {
  return L.divIcon({
    className: 'tree-marker-wrap',
    html: `<span class="tree-marker${selected ? ' tree-marker--selected' : ''}"></span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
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
  selectedTreeId,
  focusTree,
  onSelectTree,
  onViewportChange,
  onMapReady,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const renderMarkersRef = useRef<() => void>(() => {});
  const onViewportChangeRef = useRef(onViewportChange);
  const onMapReadyRef = useRef(onMapReady);
  const onSelectTreeRef = useRef(onSelectTree);

  onViewportChangeRef.current = onViewportChange;
  onMapReadyRef.current = onMapReady;
  onSelectTreeRef.current = onSelectTree;

  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      preferCanvas: true,
      minZoom: 3,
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
    map.whenReady(() => {
      onMapReadyRef.current(map);
      reportViewport();
    });

    return () => {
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
          icon: makeMarkerIcon(tree.id === selectedTreeId),
          title: tree.name ?? tree.species ?? tree.genus ?? 'Mapped tree',
          alt: tree.name ?? tree.species ?? tree.genus ?? 'Mapped tree',
          keyboard: true,
        })
          .on('click', () => onSelectTreeRef.current(tree))
          .addTo(markers);
      }
    };

    renderMarkersRef.current = renderMarkers;
    renderMarkers();
  }, [trees, selectedTreeId]);

  useEffect(() => {
    if (!focusTree) return;
    mapRef.current?.flyTo(
      [focusTree.latitude, focusTree.longitude],
      Math.max(mapRef.current.getZoom(), 16),
      { duration: 0.45 },
    );
  }, [focusTree]);

  return <div ref={containerRef} className="map-canvas" aria-label="Map of OpenStreetMap tree locations" />;
}

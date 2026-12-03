import { useCallback, useEffect, useState } from 'react';
import { MapCanvas } from './components/MapCanvas';
import { fetchTrees, getQueryBlockReason } from './lib/osm';
import type { MapBounds, TreeRecord } from './types';

interface Viewport {
  bounds: MapBounds;
  zoom: number;
}

export default function App() {
  const [viewport, setViewport] = useState<Viewport>();
  const [trees, setTrees] = useState<TreeRecord[]>([]);
  const [errorMessage, setErrorMessage] = useState('');

  const handleViewportChange = useCallback((bounds: MapBounds, zoom: number) => {
    setViewport({ bounds, zoom });
  }, []);

  useEffect(() => {
    if (!viewport) return;

    if (getQueryBlockReason(viewport.bounds, viewport.zoom)) {
      setTrees([]);
      setErrorMessage('');
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setErrorMessage('');
      fetchTrees(viewport.bounds, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) setTrees(results);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setTrees([]);
            setErrorMessage(
              error instanceof Error ? error.message : 'Tree locations could not be loaded.',
            );
          }
        });
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [viewport]);

  return (
    <main className="map-app">
      <MapCanvas trees={trees} onViewportChange={handleViewportChange} />
      {errorMessage && (
        <p className="map-error" role="status">
          {errorMessage}
        </p>
      )}
    </main>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { MapCanvas } from './components/MapCanvas';
import { fetchTrees, getQueryBlockReason, MAX_TREES_PER_QUERY } from './lib/osm';
import type { MapBounds, TreeRecord } from './types';

type LoadState = 'idle' | 'loading' | 'ready' | 'zoom' | 'area' | 'error';

interface Viewport {
  bounds: MapBounds;
  zoom: number;
}

function TreeMark({ small = false }: { small?: boolean }) {
  return (
    <svg
      className={small ? 'tree-mark tree-mark--small' : 'tree-mark'}
      viewBox="0 0 42 42"
      fill="none"
      aria-hidden="true"
    >
      <path d="M21 25.5v11.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M21 4.5c-4.1 0-7.2 3.2-7.2 7.1 0 .4 0 .8.1 1.2-3.1.6-5.3 3.1-5.3 6.1 0 3.5 2.8 6.3 6.3 6.3h12.2c3.5 0 6.3-2.8 6.3-6.3 0-3-2.2-5.5-5.3-6.1.1-.4.1-.8.1-1.2 0-3.9-3.1-7.1-7.2-7.1Z"
        fill="currentColor"
      />
      <path d="M15.1 36.7h11.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function formatLabel(tree: TreeRecord): string {
  return tree.name ?? tree.species ?? tree.genus ?? 'Unidentified tree';
}

function TreeDetails({ tree, onClose }: { tree: TreeRecord; onClose: () => void }) {
  const details = [
    ['Species', tree.species],
    ['Genus', tree.genus],
    ['Height', tree.height ? `${tree.height} m` : undefined],
    ['Trunk', tree.circumference ? `${tree.circumference} m around` : undefined],
    ['Leaf cycle', tree.leafCycle],
  ].filter((detail): detail is [string, string] => Boolean(detail[1]));

  return (
    <section className="tree-detail" aria-live="polite">
      <div className="detail-heading">
        <div>
          <span className="eyebrow">FIELD NOTE</span>
          <h3>{formatLabel(tree)}</h3>
        </div>
        <button className="icon-button close-detail" onClick={onClose} aria-label="Close tree details">
          ×
        </button>
      </div>
      <p className="detail-location">
        {tree.latitude.toFixed(5)}° {tree.latitude >= 0 ? 'N' : 'S'} ·{' '}
        {Math.abs(tree.longitude).toFixed(5)}° {tree.longitude >= 0 ? 'E' : 'W'}
      </p>
      {details.length > 0 ? (
        <dl className="detail-list">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted-copy">This tree has a location, but no extra field notes yet.</p>
      )}
      <a
        className="osm-link"
        href={`https://www.openstreetmap.org/${tree.id}`}
        target="_blank"
        rel="noreferrer"
      >
        View on OpenStreetMap <span aria-hidden="true">↗</span>
      </a>
    </section>
  );
}

export default function App() {
  const [viewport, setViewport] = useState<Viewport>();
  const [trees, setTrees] = useState<TreeRecord[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [isLimited, setIsLimited] = useState(false);
  const [search, setSearch] = useState('');
  const [knownSpeciesOnly, setKnownSpeciesOnly] = useState(false);
  const [selectedTreeId, setSelectedTreeId] = useState<string>();
  const [focusTree, setFocusTree] = useState<TreeRecord>();
  const [retryToken, setRetryToken] = useState(0);
  const [locationMessage, setLocationMessage] = useState('');
  const mapRef = useRef<L.Map | null>(null);

  const handleViewportChange = useCallback((bounds: MapBounds, zoom: number) => {
    setViewport({ bounds, zoom });
  }, []);

  const handleMapReady = useCallback((map: L.Map) => {
    mapRef.current = map;
  }, []);

  const handleSelectTree = useCallback((tree: TreeRecord) => {
    setSelectedTreeId(tree.id);
    setFocusTree(undefined);
  }, []);

  useEffect(() => {
    if (!viewport) return;

    const blockReason = getQueryBlockReason(viewport.bounds, viewport.zoom);
    if (blockReason) {
      setLoadState(blockReason);
      setTrees([]);
      setSelectedTreeId(undefined);
      setIsLimited(false);
      setErrorMessage('');
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadState('loading');
      setTrees([]);
      setSelectedTreeId(undefined);
      setIsLimited(false);
      setErrorMessage('');

      fetchTrees(viewport.bounds, controller.signal)
        .then((results) => {
          if (controller.signal.aborted) return;
          setTrees(results.slice(0, MAX_TREES_PER_QUERY));
          setIsLimited(results.length > MAX_TREES_PER_QUERY);
          setLoadState('ready');
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setTrees([]);
          setLoadState('error');
          setErrorMessage(
            error instanceof Error ? error.message : 'Tree data could not be loaded.',
          );
        });
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [viewport, retryToken]);

  const filteredTrees = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return trees.filter((tree) => {
      if (knownSpeciesOnly && !tree.species && !tree.genus) return false;
      if (!normalizedSearch) return true;
      return [tree.name, tree.species, tree.genus]
        .some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    });
  }, [knownSpeciesOnly, search, trees]);

  const selectedTree = trees.find((tree) => tree.id === selectedTreeId);

  const locateMe = () => {
    setLocationMessage('');
    if (!navigator.geolocation) {
      setLocationMessage('Location is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        mapRef.current?.flyTo([coords.latitude, coords.longitude], 15, { duration: 0.6 });
      },
      () => {
        setLocationMessage('Could not access your location. Check your browser permissions.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const statusText = {
    idle: 'Finding your first trees',
    loading: 'Looking around this neighborhood',
    ready: `${trees.length.toLocaleString()} mapped ${trees.length === 1 ? 'tree' : 'trees'}`,
    zoom: 'Zoom in to explore',
    area: 'Choose a smaller area',
    error: 'Tree data is unavailable',
  }[loadState];

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="TreeMap home">
          <span className="brand-mark"><TreeMark /></span>
          <span className="brand-word">tree<span>map</span></span>
        </a>
        <div className="topbar-title">
          <span className="eyebrow">A FIELD GUIDE TO THE URBAN CANOPY</span>
          <p>Every tree has a story.</p>
        </div>
        <a className="about-link" href="https://www.openstreetmap.org/about" target="_blank" rel="noreferrer">
          About the map <span aria-hidden="true">↗</span>
        </a>
      </header>

      <div className="workspace">
        <aside className="explorer-panel">
          <div className="panel-intro">
            <span className="section-index">01 / EXPLORE</span>
            <h1>Meet your<br /><em>neighbors.</em></h1>
            <p>A little field guide to the trees growing around you.</p>
          </div>

          <div className="search-box">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.7" />
              <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              placeholder="Try a species or name"
              aria-label="Filter visible trees by name or species"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              disabled={trees.length === 0}
            />
            {search && (
              <button className="clear-search" onClick={() => setSearch('')} aria-label="Clear search">
                ×
              </button>
            )}
          </div>

          <div className="filter-row">
            <button
              className={`filter-chip${knownSpeciesOnly ? ' filter-chip--active' : ''}`}
              onClick={() => setKnownSpeciesOnly((enabled) => !enabled)}
              aria-pressed={knownSpeciesOnly}
              disabled={trees.length === 0}
            >
              <span className="chip-dot" /> Identified only
            </button>
            <button className="locate-button" onClick={locateMe}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="10" cy="10" r="6.2" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="10" cy="10" r="2" fill="currentColor" />
                <path d="M10 1.5v2M10 16.5v2M1.5 10h2m13 0h2" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              Locate me
            </button>
          </div>

          <div className="results-heading">
            <div>
              <span className="eyebrow">IN THIS VIEW</span>
              <h2>{loadState === 'ready' ? filteredTrees.length.toLocaleString() : '—'} <span>trees</span></h2>
            </div>
            <span className={`status-pill status-pill--${loadState}`} aria-live="polite">
              <span className="status-dot" /> {statusText}
            </span>
          </div>

          {locationMessage && <p className="inline-notice" role="status">{locationMessage}</p>}

          <div className="tree-list" aria-live="polite">
            {loadState === 'loading' && (
              <div className="empty-state">
                <span className="loading-ring" />
                <strong>Taking a closer look</strong>
                <p>Finding the trees mapped in this patch.</p>
              </div>
            )}
            {loadState === 'zoom' && (
              <div className="empty-state">
                <span className="empty-illustration"><TreeMark /></span>
                <strong>Let’s get a little closer</strong>
                <p>Zoom in on a neighborhood to explore its trees. Tree records are loaded only for the area on your map.</p>
              </div>
            )}
            {loadState === 'area' && (
              <div className="empty-state">
                <span className="empty-illustration"><TreeMark /></span>
                <strong>Small patches, more detail</strong>
                <p>This view covers too much ground. Zoom in a little to keep tree lookups quick and reliable.</p>
              </div>
            )}
            {loadState === 'error' && (
              <div className="empty-state empty-state--error">
                <span className="error-mark">!</span>
                <strong>We lost the trail</strong>
                <p>{errorMessage}</p>
                <button className="retry-button" onClick={() => setRetryToken((value) => value + 1)}>
                  Try again <span aria-hidden="true">↗</span>
                </button>
              </div>
            )}
            {loadState === 'ready' && filteredTrees.length === 0 && (
              <div className="empty-state">
                <span className="empty-illustration"><TreeMark /></span>
                <strong>{search || knownSpeciesOnly ? 'No matching trees' : 'A quiet patch of green'}</strong>
                <p>
                  {search || knownSpeciesOnly
                    ? 'Try another name, or switch off the identified-only filter.'
                    : 'No mapped tree records showed up here. Try another neighborhood.'}
                </p>
              </div>
            )}
            {loadState === 'ready' && filteredTrees.length > 0 && (
              <ul className="tree-results">
                {filteredTrees.slice(0, 80).map((tree, index) => (
                  <li key={tree.id}>
                    <button
                      className={`tree-card${selectedTreeId === tree.id ? ' tree-card--selected' : ''}`}
                      onClick={() => {
                        handleSelectTree(tree);
                        setFocusTree(tree);
                      }}
                    >
                      <span className="tree-card-icon"><TreeMark small /></span>
                      <span className="tree-card-copy">
                        <strong>{formatLabel(tree)}</strong>
                        <span>{tree.name && tree.species ? tree.species : tree.genus ?? (tree.species ? 'Species identified' : 'A local tree')}</span>
                      </span>
                      <span className="tree-card-index">{String(index + 1).padStart(2, '0')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {loadState === 'ready' && filteredTrees.length > 80 && (
              <p className="limit-note">Showing the first 80 in the list. Search by species or name to find others.</p>
            )}
            {isLimited && (
              <p className="limit-note">Showing the first {MAX_TREES_PER_QUERY.toLocaleString()} trees in this view. Zoom in for a closer look.</p>
            )}
          </div>

          {selectedTree && <TreeDetails tree={selectedTree} onClose={() => setSelectedTreeId(undefined)} />}

          <footer className="panel-footer">
            <span>OPEN DATA, GROWING TOGETHER</span>
            <p>Tree records come from OpenStreetMap contributors. Coverage varies by place.</p>
          </footer>
        </aside>

        <section className="map-stage" aria-label="Explore the map">
          <div className="map-caption">
            <span className="caption-pin" />
            <span>OpenStreetMap</span>
            <span className="caption-divider">/</span>
            <span>Tree observations</span>
          </div>
          <button className="map-locate" onClick={locateMe} aria-label="Center the map on my location" title="Locate me">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="10" cy="10" r="6.2" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="10" cy="10" r="2" fill="currentColor" />
              <path d="M10 1.5v2M10 16.5v2M1.5 10h2m13 0h2" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
          <MapCanvas
            trees={filteredTrees}
            selectedTreeId={selectedTreeId}
            focusTree={focusTree}
            onSelectTree={handleSelectTree}
            onViewportChange={handleViewportChange}
            onMapReady={handleMapReady}
          />
          <div className="map-legend">
            <span><i className="legend-tree" /> Individual tree</span>
            <span><i className="legend-cluster" /> Clustered trees</span>
          </div>
          <div className="map-note">Scroll or pinch to explore <span>·</span> select a tree for its field notes</div>
        </section>
      </div>
    </main>
  );
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTreeQuery, fetchTrees, getBoundsAreaKm2, getQueryBlockReason, parseTreeResponse } from './osm';

const smallBounds = {
  south: 51.5,
  west: -0.13,
  north: 51.51,
  east: -0.11,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenStreetMap tree queries', () => {
  it('only enables queries when zoom and viewport size are bounded', () => {
    expect(getQueryBlockReason(smallBounds, 14)).toBeUndefined();
    expect(getQueryBlockReason(smallBounds, 11)).toBe('zoom');
    expect(getQueryBlockReason({
      south: -20,
      west: -20,
      north: 20,
      east: 20,
    }, 13)).toBe('area');
    expect(getBoundsAreaKm2(smallBounds)).toBeGreaterThan(0);
  });

  it('queries tree positions only within the supplied viewport', () => {
    const query = buildTreeQuery(smallBounds);
    expect(query).toContain('node["natural"="tree"]');
    expect(query).toContain('(51.5,-0.13,51.51,-0.11)');
    expect(query).toContain('out skel;');
  });

  it('maps valid tree positions and ignores incomplete elements', () => {
    expect(parseTreeResponse({
      elements: [
        { type: 'node', id: 42, lat: 51.5, lon: -0.12 },
        { type: 'way', id: 43, tags: { natural: 'tree' } },
        { type: 'node', id: 44, lat: Number.NaN, lon: -0.1 },
        null,
      ],
    })).toEqual([{
      id: 'node/42',
      latitude: 51.5,
      longitude: -0.12,
    }]);
  });

  it('splits a viewport crossing the date line into valid OSM query boxes', () => {
    const query = buildTreeQuery({
      south: -1,
      west: 179,
      north: 1,
      east: 181,
    });
    expect(query).toContain('(-1,179,1,180)');
    expect(query).toContain('(-1,-180,1,-179)');
  });

  it('reports malformed service responses instead of treating them as empty data', () => {
    expect(() => parseTreeResponse({})).toThrow('unexpected response');
  });

  it('fails over when an Overpass service is unavailable', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response('<html>service unavailable</html>', { status: 200 }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ elements: [{ type: 'node', id: 42, lat: 51.5, lon: -0.12 }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchTrees(smallBounds, new AbortController().signal))
      .resolves.toEqual([{ id: 'node/42', latitude: 51.5, longitude: -0.12 }]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('uses the regional Swiss service for Swiss map views', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ elements: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    await fetchTrees({
      south: 47.36,
      west: 8.52,
      north: 47.39,
      east: 8.56,
    }, new AbortController().signal);

    expect(fetchMock.mock.calls[0][0]).toBe('https://overpass.osm.ch/api/interpreter');
  });

  it('reports a retryable error when every available service is busy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('', { status: 502 })),
    );
    await expect(fetchTrees(smallBounds, new AbortController().signal))
      .rejects.toThrow('Try again shortly');
  });
});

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

  it('queries only tree nodes inside the supplied viewport and caps the response', () => {
    const query = buildTreeQuery(smallBounds);
    expect(query).toContain('node["natural"="tree"]');
    expect(query).toContain('(51.5,-0.13,51.51,-0.11)');
    expect(query).toContain('out body 1001');
  });

  it('maps valid tagged tree nodes and ignores incomplete elements', () => {
    expect(parseTreeResponse({
      elements: [
        {
          type: 'node',
          id: 42,
          lat: 51.5,
          lon: -0.12,
          tags: { species: 'Quercus robur', leaf_cycle: 'deciduous' },
        },
        { type: 'way', id: 43, tags: { natural: 'tree' } },
        { type: 'node', id: 44, lat: Number.NaN, lon: -0.1 },
        null,
        { type: 'node', id: 45, lat: 51.5, lon: -0.1, tags: 'invalid' },
      ],
    })).toEqual([{
      id: 'node/42',
      latitude: 51.5,
      longitude: -0.12,
      name: undefined,
      species: 'Quercus robur',
      genus: undefined,
      height: undefined,
      circumference: undefined,
      leafCycle: 'deciduous',
    }]);
  });

  it('reports malformed service responses instead of treating them as empty data', () => {
    expect(() => parseTreeResponse({})).toThrow('unexpected response');
  });

  it('surfaces an overloaded shared service as a retryable error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));
    await expect(fetchTrees(smallBounds, new AbortController().signal))
      .rejects.toThrow('shared OpenStreetMap service is busy');
  });
});

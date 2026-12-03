import type { MapBounds, TreeRecord } from '../types';

const METERS_PER_DEGREE = 111.32;
export const MAX_QUERY_AREA_KM2 = 150;
export const MIN_QUERY_ZOOM = 12;
export const MAX_TREES_PER_QUERY = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readTag(tags: unknown, key: string): string | undefined {
  if (!isRecord(tags)) return undefined;
  const value = tags[key];
  return typeof value === 'string' ? value : undefined;
}

export function getBoundsAreaKm2(bounds: MapBounds): number {
  const height = (bounds.north - bounds.south) * METERS_PER_DEGREE;
  const middleLatitude = ((bounds.north + bounds.south) / 2) * (Math.PI / 180);
  const width =
    (bounds.east - bounds.west) *
    METERS_PER_DEGREE *
    Math.cos(middleLatitude);

  return Math.abs(height * width);
}

export function getQueryBlockReason(
  bounds: MapBounds,
  zoom: number,
): 'zoom' | 'area' | undefined {
  if (zoom < MIN_QUERY_ZOOM) return 'zoom';
  if (getBoundsAreaKm2(bounds) > MAX_QUERY_AREA_KM2) return 'area';
  return undefined;
}

export function buildTreeQuery(bounds: MapBounds): string {
  const { south, west, north, east } = bounds;
  return `[out:json][timeout:20];node["natural"="tree"](${south},${west},${north},${east});out body ${MAX_TREES_PER_QUERY + 1};`;
}

export function parseTreeResponse(payload: unknown): TreeRecord[] {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('elements' in payload) ||
    !Array.isArray(payload.elements)
  ) {
    throw new Error('The OpenStreetMap service returned an unexpected response.');
  }

  return payload.elements.flatMap((element) => {
    if (
      typeof element !== 'object' ||
      element === null ||
      !('type' in element) ||
      element.type !== 'node' ||
      !('id' in element) ||
      typeof element.id !== 'number' ||
      !('lat' in element) ||
      typeof element.lat !== 'number' ||
      !('lon' in element) ||
      typeof element.lon !== 'number' ||
      !Number.isFinite(element.lat) ||
      !Number.isFinite(element.lon) ||
      ('tags' in element && !isRecord(element.tags))
    ) {
      return [];
    }

    const tags = 'tags' in element ? element.tags : undefined;
    return [{
      id: `node/${element.id}`,
      latitude: element.lat,
      longitude: element.lon,
      name: readTag(tags, 'name'),
      species: readTag(tags, 'species'),
      genus: readTag(tags, 'genus'),
      height: readTag(tags, 'height'),
      circumference: readTag(tags, 'circumference'),
      leafCycle: readTag(tags, 'leaf_cycle'),
    }];
  });
}

export async function fetchTrees(
  bounds: MapBounds,
  signal: AbortSignal,
): Promise<TreeRecord[]> {
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ data: buildTreeQuery(bounds) }),
    signal,
  });

  if (!response.ok) {
    if (response.status === 429 || response.status === 502 || response.status === 504) {
      throw new Error('The shared OpenStreetMap service is busy. Please try again shortly.');
    }
    throw new Error(`Tree data could not be loaded (HTTP ${response.status}).`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The OpenStreetMap service returned an unreadable response.');
  }

  return parseTreeResponse(payload);
}

import type { MapBounds, TreeRecord } from '../types';

const METERS_PER_DEGREE = 111.32;
export const MAX_QUERY_AREA_KM2 = 150;
export const MIN_QUERY_ZOOM = 12;

const SWISS_OVERPASS_ENDPOINT = 'https://overpass.osm.ch/api/interpreter';
const GLOBAL_OVERPASS_ENDPOINTS = [
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

function isWithinSwissServiceBounds(bounds: MapBounds): boolean {
  return (
    bounds.south >= 45.7 &&
    bounds.west >= 5.8 &&
    bounds.north <= 47.9 &&
    bounds.east <= 10.7
  );
}

function getOverpassEndpoints(bounds: MapBounds): string[] {
  return isWithinSwissServiceBounds(bounds)
    ? [SWISS_OVERPASS_ENDPOINT, ...GLOBAL_OVERPASS_ENDPOINTS]
    : GLOBAL_OVERPASS_ENDPOINTS;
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
  const longitudeSpan = bounds.east - bounds.west;
  const west =
    bounds.west >= -180 && bounds.west < 180
      ? bounds.west
      : ((bounds.west + 180) % 360 + 360) % 360 - 180;
  const east = west + longitudeSpan;
  const boxes =
    east <= 180
      ? [{ ...bounds, west, east }]
      : [
          { ...bounds, west, east: 180 },
          { ...bounds, west: -180, east: east - 360 },
        ];
  const selectors = boxes
    .map(({ south, west: boxWest, north, east: boxEast }) =>
      `node["natural"="tree"](${south},${boxWest},${north},${boxEast});`)
    .join('');
  return `[out:json][timeout:20];(${selectors});out skel;`;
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
      !Number.isFinite(element.lon)
    ) {
      return [];
    }

    return [{
      id: `node/${element.id}`,
      latitude: element.lat,
      longitude: element.lon,
    }];
  });
}

export async function fetchTrees(
  bounds: MapBounds,
  signal: AbortSignal,
): Promise<TreeRecord[]> {
  let lastError: Error | undefined;

  for (const endpoint of getOverpassEndpoints(bounds)) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: new URLSearchParams({ data: buildTreeQuery(bounds) }),
        signal,
      });

      if (!response.ok) {
        if ([429, 502, 503, 504].includes(response.status)) {
          lastError = new Error(`Overpass returned HTTP ${response.status}.`);
          continue;
        }
        throw new Error(`Tree data could not be loaded (HTTP ${response.status}).`);
      }

      const payload: unknown = await response.json();
      return parseTreeResponse(payload);
    } catch (error: unknown) {
      if (signal.aborted) throw error;
      lastError =
        error instanceof Error
          ? error
          : new Error('The OpenStreetMap service returned an unreadable response.');
    }
  }

  throw new Error(
    lastError
      ? 'Tree locations could not be loaded from the available OpenStreetMap services. Try again shortly.'
      : 'The OpenStreetMap services are unavailable. Try again shortly.',
  );
}

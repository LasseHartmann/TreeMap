export interface TreeRecord {
  id: string;
  latitude: number;
  longitude: number;
  name?: string;
  species?: string;
  genus?: string;
  height?: string;
  circumference?: string;
  leafCycle?: string;
}

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

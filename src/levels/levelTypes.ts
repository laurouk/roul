import type { BlockTypeId } from './blockCatalog';

export interface CameraConfig {
  /** Vertical field of view in degrees. */
  fov: number;
  /** Camera distance from the playable plane (z = 0) in world units. */
  distance: number;
}

export interface BoundsDef {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Placed instance of a typed catalog block; (x, y) is the center in world units, y points up. */
export interface PlacedBlock {
  type: BlockTypeId;
  x: number;
  y: number;
  z: number;
  scale?: number;
  /** Rotation in radians counter-clockwise around (x, y) (defaults to 0). */
  rotation?: number;
  color?: string;
}

export interface LevelData {
  version: number;
  id: string;
  backgroundColor: string;
  camera: CameraConfig;
  bounds: BoundsDef;
  spawn: {
    x: number;
    y: number;
  };
  items: PlacedBlock[];
}

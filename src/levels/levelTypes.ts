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

/** Solid rectangular block; (x, y) is the bottom-left corner, y points up. */
export interface BlockDef {
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
}

/** Decorative rectangular shape placed on a depth plane z (< 0 background, > 0 foreground). */
export interface DecorDef {
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  color: string;
}

export interface LevelData {
  version: number;
  id: string;
  backgroundColor: string;
  defaultBlockColor: string;
  camera: CameraConfig;
  bounds: BoundsDef;
  spawn: {
    x: number;
    y: number;
  };
  blocks: BlockDef[];
  decor: DecorDef[];
}

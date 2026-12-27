import type { Rect2D } from '../game/rectGeometry';
import type { PlacedBlock } from './levelTypes';

export type BlockTypeId = 'slab' | 'stone' | 'pillar' | 'plank';

export interface BlockTypeDef {
  id: BlockTypeId;
  label: string;
  width: number;
  height: number;
  overhang: number;
}

export const BLOCK_CATALOG: Record<BlockTypeId, BlockTypeDef> = {
  slab: { id: 'slab', label: 'Плита', width: 4.4, height: 1.4, overhang: 0.24 },
  stone: { id: 'stone', label: 'Блок', width: 2.2, height: 1.6, overhang: 0.22 },
  pillar: { id: 'pillar', label: 'Колонна', width: 1.4, height: 4.8, overhang: 0.22 },
  plank: { id: 'plank', label: 'Полка', width: 2.8, height: 0.5, overhang: 0.18 },
};

export function isBlockTypeId(value: unknown): value is BlockTypeId {
  return value === 'slab' || value === 'stone' || value === 'pillar' || value === 'plank';
}

export function isSolidBlock(item: PlacedBlock): boolean {
  return Math.abs(item.z) < 0.001;
}

export function getDefaultBlockColor(z: number): string {
  if (z <= -8) return '#e6e8ec';
  if (z < 0) return '#ced3db';
  if (Math.abs(z) < 0.001) return '#8c929c';
  return '#2c313a';
}

export function getSolidRect(item: PlacedBlock): Rect2D {
  const def = BLOCK_CATALOG[item.type];
  const scale = item.scale ?? 1;
  const width = def.width * scale;
  const height = def.height * scale;
  return {
    x: item.x - width * 0.5,
    y: item.y - height * 0.5,
    width,
    height,
    rotation: item.rotation ?? 0,
  };
}

export function getVisualRect(item: PlacedBlock): Rect2D {
  const def = BLOCK_CATALOG[item.type];
  const scale = item.scale ?? 1;
  const width = (def.width + def.overhang * 2) * scale;
  const height = (def.height + def.overhang * 2) * scale;
  return {
    x: item.x - width * 0.5,
    y: item.y - height * 0.5,
    width,
    height,
    rotation: item.rotation ?? 0,
  };
}

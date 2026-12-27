import { isBlockTypeId } from './blockCatalog';
import type { LevelData, PlacedBlock } from './levelTypes';

const DRAFT_KEY_PREFIX = 'roul:level-draft:';

function getDraftKey(levelId: string): string {
  return `${DRAFT_KEY_PREFIX}${levelId}`;
}

export function cloneLevelData(level: LevelData): LevelData {
  return {
    ...level,
    camera: { ...level.camera },
    bounds: { ...level.bounds },
    spawn: { ...level.spawn },
    items: level.items.map((item) => ({ ...item })),
  };
}

export function loadLevelWithDraft(baseLevel: LevelData): { level: LevelData; hasDraft: boolean } {
  try {
    const raw = window.localStorage.getItem(getDraftKey(baseLevel.id));
    if (!raw) {
      return { level: cloneLevelData(baseLevel), hasDraft: false };
    }

    const parsed: unknown = JSON.parse(raw);
    const validated = validateLevelDraft(parsed, baseLevel);
    if (!validated) {
      return { level: cloneLevelData(baseLevel), hasDraft: false };
    }

    return { level: validated, hasDraft: true };
  } catch {
    return { level: cloneLevelData(baseLevel), hasDraft: false };
  }
}

export function saveLevelDraft(level: LevelData): void {
  try {
    window.localStorage.setItem(getDraftKey(level.id), JSON.stringify(level));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function clearLevelDraft(levelId: string): void {
  try {
    window.localStorage.removeItem(getDraftKey(levelId));
  } catch {
    // Ignore storage restrictions.
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidItem(item: unknown): item is PlacedBlock {
  if (!isRecord(item)) {
    return false;
  }
  return (
    isBlockTypeId(item.type) &&
    isFiniteNumber(item.x) &&
    isFiniteNumber(item.y) &&
    isFiniteNumber(item.z) &&
    (item.scale === undefined || (isFiniteNumber(item.scale) && item.scale > 0)) &&
    isOptionalFiniteNumber(item.rotation) &&
    (item.color === undefined || typeof item.color === 'string')
  );
}

function validateLevelDraft(parsed: unknown, baseLevel: LevelData): LevelData | null {
  if (!isRecord(parsed)) {
    return null;
  }
  if (parsed.version !== baseLevel.version || parsed.id !== baseLevel.id) {
    return null;
  }
  if (!Array.isArray(parsed.items) || !parsed.items.every(isValidItem)) {
    return null;
  }

  return {
    version: baseLevel.version,
    id: baseLevel.id,
    backgroundColor:
      typeof parsed.backgroundColor === 'string'
        ? parsed.backgroundColor
        : baseLevel.backgroundColor,
    camera:
      isRecord(parsed.camera) &&
      isFiniteNumber(parsed.camera.fov) &&
      isFiniteNumber(parsed.camera.distance)
        ? { fov: parsed.camera.fov, distance: parsed.camera.distance }
        : { ...baseLevel.camera },
    bounds:
      isRecord(parsed.bounds) &&
      isFiniteNumber(parsed.bounds.minX) &&
      isFiniteNumber(parsed.bounds.maxX) &&
      isFiniteNumber(parsed.bounds.minY) &&
      isFiniteNumber(parsed.bounds.maxY)
        ? {
            minX: parsed.bounds.minX,
            maxX: parsed.bounds.maxX,
            minY: parsed.bounds.minY,
            maxY: parsed.bounds.maxY,
          }
        : { ...baseLevel.bounds },
    spawn:
      isRecord(parsed.spawn) && isFiniteNumber(parsed.spawn.x) && isFiniteNumber(parsed.spawn.y)
        ? { x: parsed.spawn.x, y: parsed.spawn.y }
        : { ...baseLevel.spawn },
    items: parsed.items.map((item) => ({ ...item })),
  };
}

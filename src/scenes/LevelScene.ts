import * as THREE from 'three';
import {
  BLOCK_CATALOG,
  getDefaultBlockColor,
  getSolidRect,
  isSolidBlock,
} from '../levels/blockCatalog';
import type { LevelData, PlacedBlock } from '../levels/levelTypes';
import { CameraRig } from '../game/CameraRig';
import type { InputState } from '../game/InputController';
import { PLAYER_HEIGHT, PLAYER_WIDTH, PlayerPhysics, type PlayerState } from '../game/PlayerPhysics';
import type { Rect2D } from '../game/rectGeometry';

const HERO_FILL_COLOR = '#1c2026';
const HERO_OUTLINE_COLOR = '#f5f7fa';
const HERO_OUTLINE_PAD = 0.07;
const HERO_Z = 0.01;
const OVERHANG_OPACITY = 0.42;

interface ItemVisualEntry {
  core: THREE.Mesh;
  overhang: THREE.Mesh;
}

export class LevelScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private level: LevelData;
  private readonly physics: PlayerPhysics;
  private readonly cameraRig: CameraRig;
  private readonly heroGroup: THREE.Group;

  private readonly unitPlaneGeometry: THREE.PlaneGeometry;
  private readonly coreMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly overhangMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly itemEntries: ItemVisualEntry[] = [];
  private solidRects: Rect2D[] = [];
  private solidIndexByItem = new Map<number, number>();

  private readonly heroGeometries: THREE.BufferGeometry[] = [];
  private readonly heroMaterials: THREE.Material[] = [];

  constructor(level: LevelData, width: number, height: number) {
    this.level = level;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(level.backgroundColor);

    this.physics = new PlayerPhysics(level.spawn.x, level.spawn.y);
    this.cameraRig = new CameraRig(level.camera, level.bounds, width, height);
    this.camera = this.cameraRig.camera;

    this.unitPlaneGeometry = new THREE.PlaneGeometry(1, 1);
    this.buildItems();

    this.heroGroup = this.buildHero();
    this.scene.add(this.heroGroup);

    this.syncHeroVisual();
    this.cameraRig.snapTo(this.physics.state);
  }

  getLevelData(): LevelData {
    return this.level;
  }

  getPlayerState(): Readonly<PlayerState> {
    return this.physics.state;
  }

  getCameraRig(): CameraRig {
    return this.cameraRig;
  }

  update(dt: number, input: InputState): void {
    this.physics.step(dt, input, this.solidRects);
    this.syncHeroVisual();
    this.cameraRig.update(dt, this.physics.state);
  }

  syncItemVisual(index: number): void {
    const item = this.level.items[index];
    const entry = this.itemEntries[index];
    if (!item || !entry) {
      return;
    }

    applyItemTransform(entry, item);

    const solidIdx = this.solidIndexByItem.get(index);
    if (solidIdx !== undefined) {
      this.solidRects[solidIdx] = getSolidRect(item);
    }
  }

  replaceLevel(nextLevel: LevelData, resetPlayer: boolean): void {
    this.clearItems();
    this.level = nextLevel;
    this.scene.background = new THREE.Color(nextLevel.backgroundColor);
    this.buildItems();

    if (resetPlayer) {
      this.reset();
    }
  }

  reset(): void {
    this.physics.reset(this.level.spawn.x, this.level.spawn.y);
    this.syncHeroVisual();
    this.cameraRig.snapTo(this.physics.state);
  }

  resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
  }

  dispose(): void {
    this.clearItems();
    this.unitPlaneGeometry.dispose();

    for (const mat of this.coreMaterials.values()) {
      mat.dispose();
    }
    this.coreMaterials.clear();

    for (const mat of this.overhangMaterials.values()) {
      mat.dispose();
    }
    this.overhangMaterials.clear();

    for (const geometry of this.heroGeometries) {
      geometry.dispose();
    }
    for (const material of this.heroMaterials) {
      material.dispose();
    }
    this.heroGeometries.length = 0;
    this.heroMaterials.length = 0;
  }

  private getCoreMaterial(color: string): THREE.MeshBasicMaterial {
    let mat = this.coreMaterials.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.coreMaterials.set(color, mat);
    }
    return mat;
  }

  private getOverhangMaterial(color: string): THREE.MeshBasicMaterial {
    let mat = this.overhangMaterials.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: OVERHANG_OPACITY,
        depthWrite: false,
      });
      this.overhangMaterials.set(color, mat);
    }
    return mat;
  }

  private buildItems(): void {
    this.solidRects = [];
    this.solidIndexByItem.clear();

    for (let i = 0; i < this.level.items.length; i++) {
      const item = this.level.items[i];
      const color = item.color ?? getDefaultBlockColor(item.z);

      const core = new THREE.Mesh(this.unitPlaneGeometry, this.getCoreMaterial(color));
      const overhang = new THREE.Mesh(this.unitPlaneGeometry, this.getOverhangMaterial(color));

      if (isSolidBlock(item)) {
        // Midground overhang renders in front of hero so feet/sides immerse into it.
        core.renderOrder = 5;
        overhang.renderOrder = 20;
        this.solidIndexByItem.set(i, this.solidRects.length);
        this.solidRects.push(getSolidRect(item));
      } else if (item.z < 0) {
        core.renderOrder = 1;
        overhang.renderOrder = 2;
      } else {
        core.renderOrder = 30;
        overhang.renderOrder = 31;
      }

      const entry: ItemVisualEntry = { core, overhang };
      applyItemTransform(entry, item);
      this.itemEntries.push(entry);
      this.scene.add(core, overhang);
    }
  }

  private clearItems(): void {
    for (const entry of this.itemEntries) {
      this.scene.remove(entry.core, entry.overhang);
    }
    this.itemEntries.length = 0;
    this.solidRects = [];
    this.solidIndexByItem.clear();
  }

  private buildHero(): THREE.Group {
    const group = new THREE.Group();

    const outlineGeometry = new THREE.PlaneGeometry(
      PLAYER_WIDTH + HERO_OUTLINE_PAD,
      PLAYER_HEIGHT + HERO_OUTLINE_PAD,
    );
    const outlineMaterial = new THREE.MeshBasicMaterial({ color: HERO_OUTLINE_COLOR });
    const outlineMesh = new THREE.Mesh(outlineGeometry, outlineMaterial);
    outlineMesh.position.set(0, PLAYER_HEIGHT * 0.5, -0.002);
    outlineMesh.renderOrder = 10;

    const fillGeometry = new THREE.PlaneGeometry(PLAYER_WIDTH, PLAYER_HEIGHT);
    const fillMaterial = new THREE.MeshBasicMaterial({ color: HERO_FILL_COLOR });
    const fillMesh = new THREE.Mesh(fillGeometry, fillMaterial);
    fillMesh.position.set(0, PLAYER_HEIGHT * 0.5, 0);
    fillMesh.renderOrder = 10;

    this.heroGeometries.push(outlineGeometry, fillGeometry);
    this.heroMaterials.push(outlineMaterial, fillMaterial);

    group.add(outlineMesh, fillMesh);
    return group;
  }

  private syncHeroVisual(): void {
    const s = this.physics.state;
    this.heroGroup.position.set(s.x, s.y, HERO_Z);
    this.heroGroup.rotation.z = s.leanAngle;
  }
}

function applyItemTransform(entry: ItemVisualEntry, item: PlacedBlock): void {
  const def = BLOCK_CATALOG[item.type];
  const scale = item.scale ?? 1;
  const rot = item.rotation ?? 0;

  const coreW = def.width * scale;
  const coreH = def.height * scale;
  const visW = (def.width + def.overhang * 2) * scale;
  const visH = (def.height + def.overhang * 2) * scale;

  const isMid = isSolidBlock(item);
  const coreZ = isMid ? 0 : item.z;
  const overhangZ = isMid ? 0.02 : item.z + 0.01;

  entry.core.position.set(item.x, item.y, coreZ);
  entry.core.scale.set(coreW, coreH, 1);
  entry.core.rotation.z = rot;

  entry.overhang.position.set(item.x, item.y, overhangZ);
  entry.overhang.scale.set(visW, visH, 1);
  entry.overhang.rotation.z = rot;
}

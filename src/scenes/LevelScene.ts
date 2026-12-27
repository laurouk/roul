import * as THREE from 'three';
import type { LevelData } from '../levels/levelTypes';
import { CameraRig } from '../game/CameraRig';
import type { InputState } from '../game/InputController';
import { PLAYER_HEIGHT, PLAYER_WIDTH, PlayerPhysics, type PlayerState } from '../game/PlayerPhysics';

const HERO_FILL_COLOR = '#1c2026';
const HERO_OUTLINE_COLOR = '#f5f7fa';
const HERO_OUTLINE_PAD = 0.07;
const HERO_Z = 0.05;

export class LevelScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private level: LevelData;
  private readonly physics: PlayerPhysics;
  private readonly cameraRig: CameraRig;
  private readonly heroGroup: THREE.Group;

  private readonly unitPlaneGeometry: THREE.PlaneGeometry;
  private readonly rectMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly blockMeshes: THREE.Mesh[] = [];
  private readonly decorMeshes: THREE.Mesh[] = [];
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
    this.buildRectMeshes();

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
    this.physics.step(dt, input, this.level.blocks);
    this.syncHeroVisual();
    this.cameraRig.update(dt, this.physics.state);
  }

  syncRectMesh(kind: 'block' | 'decor', index: number): void {
    if (kind === 'block') {
      const def = this.level.blocks[index];
      const mesh = this.blockMeshes[index];
      if (def && mesh) {
        applyRectTransform(mesh, def.x, def.y, def.width, def.height, 0, def.rotation ?? 0);
      }
      return;
    }

    const def = this.level.decor[index];
    const mesh = this.decorMeshes[index];
    if (def && mesh) {
      applyRectTransform(mesh, def.x, def.y, def.width, def.height, def.z, def.rotation ?? 0);
    }
  }

  replaceLevel(nextLevel: LevelData, resetPlayer: boolean): void {
    this.clearRectMeshes();
    this.level = nextLevel;
    this.scene.background = new THREE.Color(nextLevel.backgroundColor);
    this.buildRectMeshes();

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
    this.clearRectMeshes();
    this.unitPlaneGeometry.dispose();
    for (const mat of this.rectMaterials.values()) {
      mat.dispose();
    }
    this.rectMaterials.clear();

    for (const geometry of this.heroGeometries) {
      geometry.dispose();
    }
    for (const material of this.heroMaterials) {
      material.dispose();
    }
    this.heroGeometries.length = 0;
    this.heroMaterials.length = 0;
  }

  private getRectMaterial(color: string): THREE.MeshBasicMaterial {
    let mat = this.rectMaterials.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.rectMaterials.set(color, mat);
    }
    return mat;
  }

  private buildRectMeshes(): void {
    for (const item of this.level.decor) {
      const mesh = new THREE.Mesh(this.unitPlaneGeometry, this.getRectMaterial(item.color));
      applyRectTransform(mesh, item.x, item.y, item.width, item.height, item.z, item.rotation ?? 0);
      this.decorMeshes.push(mesh);
      this.scene.add(mesh);
    }

    for (const block of this.level.blocks) {
      const color = block.color ?? this.level.defaultBlockColor;
      const mesh = new THREE.Mesh(this.unitPlaneGeometry, this.getRectMaterial(color));
      applyRectTransform(mesh, block.x, block.y, block.width, block.height, 0, block.rotation ?? 0);
      this.blockMeshes.push(mesh);
      this.scene.add(mesh);
    }
  }

  private clearRectMeshes(): void {
    for (const mesh of this.decorMeshes) {
      this.scene.remove(mesh);
    }
    for (const mesh of this.blockMeshes) {
      this.scene.remove(mesh);
    }
    this.decorMeshes.length = 0;
    this.blockMeshes.length = 0;
  }

  private buildHero(): THREE.Group {
    const group = new THREE.Group();

    const outlineGeometry = new THREE.PlaneGeometry(
      PLAYER_WIDTH + HERO_OUTLINE_PAD,
      PLAYER_HEIGHT + HERO_OUTLINE_PAD,
    );
    const outlineMaterial = new THREE.MeshBasicMaterial({ color: HERO_OUTLINE_COLOR });
    const outlineMesh = new THREE.Mesh(outlineGeometry, outlineMaterial);
    outlineMesh.position.set(0, PLAYER_HEIGHT * 0.5, -0.005);

    const fillGeometry = new THREE.PlaneGeometry(PLAYER_WIDTH, PLAYER_HEIGHT);
    const fillMaterial = new THREE.MeshBasicMaterial({ color: HERO_FILL_COLOR });
    const fillMesh = new THREE.Mesh(fillGeometry, fillMaterial);
    fillMesh.position.set(0, PLAYER_HEIGHT * 0.5, 0);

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

function applyRectTransform(
  mesh: THREE.Mesh,
  x: number,
  y: number,
  width: number,
  height: number,
  z: number,
  rotation: number,
): void {
  mesh.position.set(x + width * 0.5, y + height * 0.5, z);
  mesh.scale.set(width, height, 1);
  mesh.rotation.z = rotation;
}

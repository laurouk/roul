import * as THREE from 'three';
import type { LevelData } from '../levels/levelTypes';
import { CameraRig } from '../game/CameraRig';
import type { InputState } from '../game/InputController';
import { PLAYER_HEIGHT, PLAYER_WIDTH, PlayerPhysics } from '../game/PlayerPhysics';

const HERO_FILL_COLOR = '#1c2026';
const HERO_OUTLINE_COLOR = '#f5f7fa';
const HERO_OUTLINE_PAD = 0.07;
const HERO_Z = 0.05;

export class LevelScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly level: LevelData;
  private readonly physics: PlayerPhysics;
  private readonly cameraRig: CameraRig;
  private readonly heroGroup: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(level: LevelData, width: number, height: number) {
    this.level = level;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(level.backgroundColor);

    this.physics = new PlayerPhysics(level.spawn.x, level.spawn.y);
    this.cameraRig = new CameraRig(level.camera, level.bounds, width, height);
    this.camera = this.cameraRig.camera;

    this.buildRectangles();
    this.heroGroup = this.buildHero();
    this.scene.add(this.heroGroup);

    this.syncHeroVisual();
    this.cameraRig.snapTo(this.physics.state);
  }

  update(dt: number, input: InputState): void {
    this.physics.step(dt, input, this.level.blocks);
    this.syncHeroVisual();
    this.cameraRig.update(dt, this.physics.state);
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
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const material of this.materials) {
      material.dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
  }

  private buildRectangles(): void {
    const materialCache = new Map<string, THREE.MeshBasicMaterial>();
    const getMaterial = (color: string) => {
      let mat = materialCache.get(color);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ color });
        materialCache.set(color, mat);
        this.materials.push(mat);
      }
      return mat;
    };

    for (const item of this.level.decor) {
      this.addPlane(item.x, item.y, item.width, item.height, item.z, getMaterial(item.color));
    }

    for (const block of this.level.blocks) {
      const color = block.color ?? this.level.defaultBlockColor;
      this.addPlane(block.x, block.y, block.width, block.height, 0, getMaterial(color));
    }
  }

  private addPlane(
    x: number,
    y: number,
    width: number,
    height: number,
    z: number,
    material: THREE.MeshBasicMaterial,
  ): void {
    const geometry = new THREE.PlaneGeometry(width, height);
    this.geometries.push(geometry);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x + width * 0.5, y + height * 0.5, z);
    this.scene.add(mesh);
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

    this.geometries.push(outlineGeometry, fillGeometry);
    this.materials.push(outlineMaterial, fillMaterial);

    group.add(outlineMesh, fillMesh);
    return group;
  }

  private syncHeroVisual(): void {
    const s = this.physics.state;
    this.heroGroup.position.set(s.x, s.y, HERO_Z);
    this.heroGroup.rotation.z = s.leanAngle;
  }
}

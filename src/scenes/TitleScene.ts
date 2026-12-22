import * as THREE from 'three';
import vertexShader from '../shaders/orb.vert.glsl?raw';
import fragmentShader from '../shaders/orb.frag.glsl?raw';

export class TitleScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly geometry: THREE.IcosahedronGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly orb: THREE.Mesh;

  constructor(width: number, height: number) {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, width / Math.max(height, 1), 0.1, 100);
    this.camera.position.set(0, 0, 4.4);

    this.geometry = new THREE.IcosahedronGeometry(1.15, 5);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
      },
    });

    this.orb = new THREE.Mesh(this.geometry, this.material);
    this.scene.add(this.orb);
  }

  update(elapsedSec: number): void {
    this.material.uniforms.uTime.value = elapsedSec;
    this.orb.rotation.y = elapsedSec * 0.18;
    this.orb.rotation.x = Math.sin(elapsedSec * 0.25) * 0.15;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

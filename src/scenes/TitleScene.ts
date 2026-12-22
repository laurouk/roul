import * as THREE from 'three';
import titleForestUrl from '../assets/title-forest.jpg';
import bgVertexShader from '../shaders/background.vert.glsl?raw';
import bgFragmentShader from '../shaders/background.frag.glsl?raw';
import orbVertexShader from '../shaders/orb.vert.glsl?raw';
import orbFragmentShader from '../shaders/orb.frag.glsl?raw';

export class TitleScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly bgTexture: THREE.Texture;
  private readonly bgGeometry: THREE.PlaneGeometry;
  private readonly bgMaterial: THREE.ShaderMaterial;
  private readonly bgMesh: THREE.Mesh;

  private readonly orbGeometry: THREE.IcosahedronGeometry;
  private readonly orbMaterial: THREE.ShaderMaterial;
  private readonly orb: THREE.Mesh;

  constructor(width: number, height: number) {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, width / Math.max(height, 1), 0.1, 100);
    this.camera.position.set(0, 0, 4.4);

    const resolution = new THREE.Vector2(Math.max(width, 1), Math.max(height, 1));
    const imageResolution = new THREE.Vector2(1920, 990);

    const loader = new THREE.TextureLoader();
    this.bgTexture = loader.load(titleForestUrl, (tex) => {
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        this.bgMaterial.uniforms.uImageResolution.value.set(img.naturalWidth, img.naturalHeight);
        this.orbMaterial.uniforms.uImageResolution.value.set(img.naturalWidth, img.naturalHeight);
      }
    });
    // Raw ShaderMaterial samples texture directly without automatic sRGB->linear decoding.
    this.bgTexture.colorSpace = THREE.NoColorSpace;
    this.bgTexture.wrapS = THREE.MirroredRepeatWrapping;
    this.bgTexture.wrapT = THREE.MirroredRepeatWrapping;
    this.bgTexture.minFilter = THREE.LinearFilter;
    this.bgTexture.magFilter = THREE.LinearFilter;
    this.bgTexture.generateMipmaps = false;

    this.bgGeometry = new THREE.PlaneGeometry(2, 2);
    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: bgVertexShader,
      fragmentShader: bgFragmentShader,
      uniforms: {
        uBgTexture: { value: this.bgTexture },
        uResolution: { value: resolution.clone() },
        uImageResolution: { value: imageResolution.clone() },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.bgMesh = new THREE.Mesh(this.bgGeometry, this.bgMaterial);
    this.bgMesh.renderOrder = -1;
    this.bgMesh.frustumCulled = false;
    this.scene.add(this.bgMesh);

    this.orbGeometry = new THREE.IcosahedronGeometry(0.95, 5);
    this.orbMaterial = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uBgTexture: { value: this.bgTexture },
        uResolution: { value: resolution.clone() },
        uImageResolution: { value: imageResolution.clone() },
      },
    });
    this.orb = new THREE.Mesh(this.orbGeometry, this.orbMaterial);
    this.orb.renderOrder = 1;
    this.scene.add(this.orb);
  }

  update(elapsedSec: number): void {
    this.orbMaterial.uniforms.uTime.value = elapsedSec;

    // Smooth figure-eight glide across the forest, moon, crows, and starry cloak.
    const maxDriftX = Math.min(1.65, Math.max(0.55, this.camera.aspect * 0.85));
    const phase = elapsedSec * 0.42 + 0.55;
    this.orb.position.set(
      Math.sin(phase) * maxDriftX,
      Math.sin(phase * 2.0) * 0.36 - 0.06,
      Math.cos(phase) * 0.25,
    );

    this.orb.rotation.y = elapsedSec * 0.22;
    this.orb.rotation.x = Math.sin(elapsedSec * 0.3) * 0.16;
  }

  resize(width: number, height: number): void {
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    this.camera.aspect = safeWidth / safeHeight;
    this.camera.updateProjectionMatrix();
    this.bgMaterial.uniforms.uResolution.value.set(safeWidth, safeHeight);
    this.orbMaterial.uniforms.uResolution.value.set(safeWidth, safeHeight);
  }

  dispose(): void {
    this.bgGeometry.dispose();
    this.bgMaterial.dispose();
    this.orbGeometry.dispose();
    this.orbMaterial.dispose();
    this.bgTexture.dispose();
  }
}

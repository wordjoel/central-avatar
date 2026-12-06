import * as THREE from 'three';
import type { AvatarConfig } from '@shared/types';
import { findPortraitPreset, type PortraitPreset } from '@shared/portraits';
import type { FacePose } from '../pose';
import { MAX_WARP_POINTS, mouthOpenAmount, textureWindow, warpPoints } from './warp';

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Três texturas alinhadas do mesmo retrato (repouso, boca aberta, olhos fechados) são
 * amostradas com o MESMO uv. Como as variantes são idênticas fora da boca e dos olhos,
 * a mistura com máscara suave vira um morph real — sem desenhar boca ou pálpebra falsas.
 * O warp gaussiano move cabeça, lábios e íris por cima das três.
 */
const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  #define MAX_POINTS ${MAX_WARP_POINTS}

  uniform sampler2D uMap;
  uniform sampler2D uMapOpen;
  uniform sampler2D uMapClosed;
  uniform vec2 uWindowScale;
  uniform vec2 uWindowOffset;
  uniform vec3 uPoint[MAX_POINTS];
  uniform vec2 uOffset[MAX_POINTS];
  uniform vec4 uMouth;
  uniform float uMouthOpen;
  uniform vec4 uEyeL;
  uniform vec4 uEyeR;
  uniform float uBlink;
  varying vec2 vUv;

  float ellipseMask(vec2 uv, vec4 area) {
    vec2 delta = (uv - area.xy) / max(area.zw, vec2(0.0008));
    return 1.0 - smoothstep(0.55, 1.0, length(delta));
  }

  void main() {
    vec2 tuv = vUv * uWindowScale + uWindowOffset;

    vec2 disp = vec2(0.0);
    for (int i = 0; i < MAX_POINTS; i++) {
      vec3 p = uPoint[i];
      if (p.z <= 0.0) continue;
      vec2 delta = tuv - p.xy;
      float weight = exp(-dot(delta, delta) / (p.z * p.z));
      disp += weight * uOffset[i];
    }

    vec2 st = clamp(tuv + disp, vec2(0.0015), vec2(0.9985));
    vec3 color = texture2D(uMap, st).rgb;

    // Boca: mistura com a variante de boca aberta.
    float mouth = ellipseMask(tuv, uMouth) * uMouthOpen;
    if (mouth > 0.002) {
      color = mix(color, texture2D(uMapOpen, st).rgb, mouth);
    }

    // Olhos: mistura com a variante de olhos fechados.
    float eyes = max(ellipseMask(tuv, uEyeL), ellipseMask(tuv, uEyeR)) * uBlink;
    if (eyes > 0.002) {
      color = mix(color, texture2D(uMapClosed, st).rgb, eyes);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

export interface PortraitSceneCallbacks {
  onReady?: () => void;
  onError?: () => void;
}

/**
 * Palco fotorrealista: retratos reais animados na GPU pela mesma pose facial do rig 3D.
 * Não depende de modelo, vídeo ou GPU no servidor.
 */
export class PortraitScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly preset: PortraitPreset;
  private readonly textures: THREE.Texture[] = [];
  private width = 1;
  private height = 1;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, config: AvatarConfig, callbacks: PortraitSceneCallbacks = {}) {
    const preset = config.appearance.portrait
      ? findPortraitPreset(config.appearance.portrait.presetId)
      : null;
    if (!preset) throw new Error('Avatar sem retrato configurado.');
    this.preset = preset;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // O retrato é exibido cru (sRGB de ponta a ponta) para preservar as cores do ativo.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    this.camera.position.z = 2;

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: false,
      depthTest: false,
      uniforms: {
        uMap: { value: null },
        uMapOpen: { value: null },
        uMapClosed: { value: null },
        uWindowScale: { value: new THREE.Vector2(1, 1) },
        uWindowOffset: { value: new THREE.Vector2(0, 0) },
        uPoint: {
          value: Array.from({ length: MAX_WARP_POINTS }, () => new THREE.Vector3(0, 0, -1)),
        },
        uOffset: { value: Array.from({ length: MAX_WARP_POINTS }, () => new THREE.Vector2(0, 0)) },
        uMouth: { value: new THREE.Vector4(0.5, 0.5, 0.05, 0.02) },
        uMouthOpen: { value: 0 },
        uEyeL: { value: new THREE.Vector4(0.45, 0.6, 0.03, 0.02) },
        uEyeR: { value: new THREE.Vector4(0.55, 0.6, 0.03, 0.02) },
        uBlink: { value: 0 },
      },
    });

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.mesh);

    const framing = textureWindow(preset);
    this.material.uniforms.uWindowScale.value.set(framing.scaleX, framing.scaleY);
    this.material.uniforms.uWindowOffset.value.set(framing.offsetX, framing.offsetY);

    const { faceX, eyeY, eyeOffsetX, eyeRadius } = preset.calibration;
    this.material.uniforms.uEyeL.value.set(
      faceX - eyeOffsetX,
      1 - eyeY,
      eyeRadius * 2.1,
      eyeRadius * 1.5,
    );
    this.material.uniforms.uEyeR.value.set(
      faceX + eyeOffsetX,
      1 - eyeY,
      eyeRadius * 2.1,
      eyeRadius * 1.5,
    );

    const loader = new THREE.TextureLoader();
    const loadTexture = (src: string, onLoad: (texture: THREE.Texture) => void): void => {
      loader.load(
        src,
        (texture) => {
          if (this.disposed) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.NoColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;
          this.textures.push(texture);
          onLoad(texture);
        },
        undefined,
        () => callbacks.onError?.(),
      );
    };

    loadTexture(preset.src, (texture) => {
      this.material.uniforms.uMap.value = texture;
      // Até as variantes chegarem, elas usam o próprio retrato de repouso.
      this.material.uniforms.uMapOpen.value = texture;
      this.material.uniforms.uMapClosed.value = texture;
      callbacks.onReady?.();
    });
    loadTexture(preset.variants.open, (texture) => {
      this.material.uniforms.uMapOpen.value = texture;
    });
    loadTexture(preset.variants.closed, (texture) => {
      this.material.uniforms.uMapClosed.value = texture;
    });

    this.applyFraming(framing.panelAspect);
  }

  /** Aparência vetorial não altera o retrato; trocar de preset reconstrói o palco. */
  setConfig(_config: AvatarConfig): void {}

  resize(width: number, height: number): void {
    if (this.disposed || width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.left = -aspect;
    this.camera.right = aspect;
    this.camera.top = 1;
    this.camera.bottom = -1;
    this.camera.updateProjectionMatrix();
    this.applyFraming(textureWindow(this.preset).panelAspect);
  }

  private applyFraming(panelAspect: number): void {
    const aspect = this.width / this.height;
    // Encolhe o painel apenas quando o palco é mais estreito que o retrato.
    const fit = Math.min(1, (aspect * 0.96) / panelAspect);
    this.mesh.scale.set(panelAspect * fit, fit, 1);
  }

  setPose(pose: FacePose): void {
    if (this.disposed) return;
    const points = warpPoints(pose, this.preset.calibration);
    const pointUniform = this.material.uniforms.uPoint.value as THREE.Vector3[];
    const offsetUniform = this.material.uniforms.uOffset.value as THREE.Vector2[];

    for (let i = 0; i < pointUniform.length; i += 1) {
      const point = points[i];
      if (!point) {
        pointUniform[i].set(0, 0, -1);
        offsetUniform[i].set(0, 0);
        continue;
      }
      pointUniform[i].set(point.x, point.y, point.radius);
      offsetUniform[i].set(point.dx, point.dy);
    }

    const { faceX, mouthY, mouthHalfWidth } = this.preset.calibration;
    // Máscara generosa: fora da boca as duas texturas são idênticas, então a mistura
    // não deixa fantasma. Ela só precisa conter toda a área alterada pela variante.
    this.material.uniforms.uMouth.value.set(
      faceX,
      1 - mouthY,
      mouthHalfWidth * 1.7,
      mouthHalfWidth * 0.95,
    );
    this.material.uniforms.uMouthOpen.value = mouthOpenAmount(pose);
    this.material.uniforms.uBlink.value = Math.max(0, Math.min(1, pose.blink));
    // Respiração desloca o painel inteiro de forma quase imperceptível.
    this.mesh.position.y = Number.isFinite(pose.breath) ? pose.breath * 0.004 : 0;
  }

  render(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
    this.renderer.dispose();
  }
}

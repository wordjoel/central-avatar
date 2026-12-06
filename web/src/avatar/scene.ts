import * as THREE from 'three';
import type { AvatarConfig, FaceShape } from '@shared/types';
import type { FacePose } from './pose';

const FACE_WIDTH: Record<FaceShape, number> = { oval: 1, round: 1.05, square: 1.02, heart: 0.97, long: 0.9 };
const FACE_HEIGHT: Record<FaceShape, number> = { oval: 1, round: 0.96, square: 0.99, heart: 1, long: 1.06 };
const JAW_WIDTH: Record<FaceShape, number> = { oval: 0.9, round: 1.05, square: 1.15, heart: 0.8, long: 0.88 };

const HEAD_X = 0.6;
const HEAD_Y = 0.78;
const HEAD_Z = 0.56;

const BASE = {
  browY: 0.26,
  browZ: 0.52,
  browRot: 0.11,
  mouthY: -0.305,
  mouthZ: 0.505,
  upperLipY: 0.03,
  lowerLipY: -0.032,
  jawPivotY: -0.3,
};

interface EyeRig {
  group: THREE.Group;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
}

interface Rig {
  root: THREE.Group;
  head: THREE.Group;
  jawPivot: THREE.Group;
  eyeLeft: EyeRig;
  eyeRight: EyeRig;
  browLeft: THREE.Mesh;
  browRight: THREE.Mesh;
  mouth: THREE.Group;
  innerMouth: THREE.Mesh;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  teeth: THREE.Mesh;
  hair: THREE.Group;
  accessory: THREE.Group;
  torso: THREE.Mesh;
  materials: {
    skin: THREE.MeshStandardMaterial;
    lips: THREE.MeshStandardMaterial;
    hair: THREE.MeshStandardMaterial;
    brow: THREE.MeshStandardMaterial;
    clothing: THREE.MeshStandardMaterial;
    iris: THREE.MeshStandardMaterial;
  };
}

function structureKey(config: AvatarConfig): string {
  return [
    config.appearance.faceShape,
    config.appearance.hair.style,
    config.appearance.clothing.style,
    config.appearance.accessory,
    config.appearance.presentation,
    Math.round(config.appearance.age / 15),
  ].join('|');
}

function shade(hex: string, amount: number): string {
  const color = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  color.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return `#${color.getHexString()}`;
}

function ellipsoid(
  sx: number,
  sy: number,
  sz: number,
  material: THREE.Material,
  segments = 32,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.max(16, Math.round(segments / 2))), material);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function buildEye(
  config: AvatarConfig,
  skin: THREE.Material,
  white: THREE.Material,
  iris: THREE.Material,
  pupil: THREE.Material,
  highlight: THREE.Material,
  x: number,
): EyeRig {
  const group = new THREE.Group();
  group.position.set(x, 0.11, 0.495);

  const sclera = ellipsoid(0.095, 0.079, 0.078, white, 28);
  group.add(sclera);

  const irisMesh = ellipsoid(0.048, 0.048, 0.022, iris, 24);
  irisMesh.position.set(0, 0, 0.066);
  group.add(irisMesh);

  const pupilMesh = ellipsoid(0.022, 0.022, 0.012, pupil, 16);
  pupilMesh.position.set(0, 0, 0.079);
  group.add(pupilMesh);

  const glint = ellipsoid(0.011, 0.011, 0.007, highlight, 12);
  glint.position.set(0.018, 0.02, 0.085);
  group.add(glint);

  // Pálpebra superior: domo que cobre apenas o topo do globo quando aberta e gira ao piscar.
  const lidGeometry = new THREE.SphereGeometry(0.096, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.32);
  const upperLid = new THREE.Mesh(lidGeometry, skin);
  upperLid.position.set(0, 0, 0);
  upperLid.rotation.x = -0.14;
  group.add(upperLid);

  const lowerGeometry = new THREE.SphereGeometry(0.096, 28, 18, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44);
  const lowerLid = new THREE.Mesh(lowerGeometry, skin);
  lowerLid.rotation.x = 0;
  group.add(lowerLid);

  // Lash line sutil para dar profundidade ao olhar.
  const lash = ellipsoid(0.094, 0.009, 0.042, new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.8 }), 18);
  lash.position.set(0, 0.074, 0.036);
  group.add(lash);

  void config;
  return { group, upperLid, lowerLid };
}

function buildHair(config: AvatarConfig, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const style = config.appearance.hair.style;
  const faceW = FACE_WIDTH[config.appearance.faceShape];

  if (style === 'bald') {
    const stubble = ellipsoid(HEAD_X * faceW * 1.005, HEAD_Y * 1.005, HEAD_Z * 1.005, material, 40);
    stubble.position.y = 0.005;
    stubble.scale.multiplyScalar(0.995);
    stubble.visible = false;
    group.add(stubble);
    return group;
  }

  // Cap com inclinação para trás: revela a testa e baixa a nuca (linha de cabelo natural).
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.35),
    material,
  );
  cap.scale.set(HEAD_X * faceW * 1.035, HEAD_Y * 1.04, HEAD_Z * 1.05);
  cap.position.y = 0.03;
  cap.rotation.x = -0.16;
  group.add(cap);

  const back = ellipsoid(HEAD_X * faceW * 0.94, HEAD_Y * 0.6, HEAD_Z * 0.6, material, 32);
  back.position.set(0, 0.02, -0.26);
  group.add(back);

  const sideLeft = ellipsoid(0.09, 0.22, 0.24, material, 24);
  sideLeft.position.set(-HEAD_X * faceW * 0.9, -0.06, -0.12);
  group.add(sideLeft);
  const sideRight = sideLeft.clone();
  sideRight.position.x *= -1;
  group.add(sideRight);

  // Franja suave: quebra a linha reta do cap e dá profundidade à testa.
  if (style !== 'bun') {
    const fringe = ellipsoid(0.42, 0.09, 0.14, material, 24);
    fringe.position.set(0, 0.35, 0.36);
    fringe.rotation.z = 0.08;
    fringe.rotation.x = 0.3;
    group.add(fringe);
  }

  if (style === 'medium' || style === 'long' || style === 'curly') {
    const nape = ellipsoid(HEAD_X * faceW * 0.9, 0.32, HEAD_Z * 0.55, material, 24);
    nape.position.set(0, -0.28, -0.2);
    group.add(nape);
  }

  if (style === 'long') {
    const strandLeft = ellipsoid(0.12, 0.48, 0.18, material, 24);
    strandLeft.position.set(-HEAD_X * faceW * 0.84, -0.55, -0.16);
    group.add(strandLeft);
    const strandRight = strandLeft.clone();
    strandRight.position.x *= -1;
    group.add(strandRight);

    const backSheet = ellipsoid(0.42, 0.52, 0.16, material, 24);
    backSheet.position.set(0, -0.5, -0.32);
    group.add(backSheet);
  }

  if (style === 'bun') {
    const bun = ellipsoid(0.17, 0.15, 0.15, material, 24);
    bun.position.set(0, 0.5, -0.46);
    group.add(bun);
  }

  if (style === 'curly') {
    const clumpGeometry = new THREE.SphereGeometry(0.075, 12, 8);
    const random = (seed: number): number => {
      const x = Math.sin(seed * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < 46; i += 1) {
      const theta = Math.acos(1 - (i / 46) * 0.85);
      const phi = i * 2.399963;
      const clump = new THREE.Mesh(clumpGeometry, material);
      clump.position.set(
        Math.sin(theta) * Math.cos(phi) * HEAD_X * faceW * 1.06,
        0.05 + Math.cos(theta) * HEAD_Y * 1.02,
        Math.sin(theta) * Math.sin(phi) * HEAD_Z * 1.08,
      );
      const jitter = 0.8 + random(i) * 0.5;
      clump.scale.setScalar(jitter);
      group.add(clump);
    }
  }

  return group;
}

function buildAccessory(config: AvatarConfig, metal: THREE.Material, y: number): THREE.Group {
  const group = new THREE.Group();
  const accessory = config.appearance.accessory;

  if (accessory === 'glasses' || accessory === 'glasses-earrings') {
    const lensGeometry = new THREE.TorusGeometry(0.098, 0.008, 10, 32);
    const left = new THREE.Mesh(lensGeometry, metal);
    left.position.set(-0.235, y, 0.6);
    left.scale.set(1, 0.82, 1);
    group.add(left);
    const right = left.clone();
    right.position.x = 0.235;
    group.add(right);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.012), metal);
    bridge.position.set(0, y + 0.01, 0.6);
    group.add(bridge);

    const templeGeometry = new THREE.BoxGeometry(0.01, 0.01, 0.26);
    const templeLeft = new THREE.Mesh(templeGeometry, metal);
    templeLeft.position.set(-0.33, y + 0.01, 0.47);
    templeLeft.rotation.y = 0.32;
    group.add(templeLeft);
    const templeRight = templeLeft.clone();
    templeRight.position.x = 0.33;
    templeRight.rotation.y = -0.32;
    group.add(templeRight);
  }

  if (accessory === 'earrings' || accessory === 'glasses-earrings') {
    const ringGeometry = new THREE.TorusGeometry(0.03, 0.006, 8, 20);
    const left = new THREE.Mesh(ringGeometry, metal);
    left.position.set(-HEAD_X * 0.95, -0.12, 0.04);
    group.add(left);
    const right = left.clone();
    right.position.x = HEAD_X * 0.95;
    group.add(right);
  }

  return group;
}

function buildRig(config: AvatarConfig): Rig {
  const appearance = config.appearance;
  const faceShape = appearance.faceShape;
  const faceW = FACE_WIDTH[faceShape];
  const faceH = FACE_HEIGHT[faceShape];
  const masculine = appearance.presentation === 'masculine';
  const roughness = 0.46 + (appearance.age - 18) / 260;

  const materials = {
    skin: new THREE.MeshStandardMaterial({ color: appearance.skinTone, roughness, metalness: 0 }),
    lips: new THREE.MeshStandardMaterial({
      color: masculine ? '#9c635f' : '#ad5f68',
      roughness: 0.42,
      metalness: 0,
    }),
    hair: new THREE.MeshStandardMaterial({ color: appearance.hair.color, roughness: 0.72, metalness: 0.02 }),
    brow: new THREE.MeshStandardMaterial({
      color: shade(appearance.hair.color, -0.04),
      roughness: 0.8,
    }),
    clothing: new THREE.MeshStandardMaterial({ color: appearance.clothing.color, roughness: 0.86, metalness: 0.02 }),
    iris: new THREE.MeshStandardMaterial({ color: appearance.eyeColor, roughness: 0.12, metalness: 0.1 }),
  };

  const root = new THREE.Group();
  const head = new THREE.Group();
  root.add(head);

  // Crânio
  const skull = ellipsoid(HEAD_X * faceW, HEAD_Y * faceH, HEAD_Z, materials.skin, 56);
  head.add(skull);

  // Mandíbula e queixo (giram com a abertura da boca)
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, BASE.jawPivotY, 0.06);
  head.add(jawPivot);

  const chin = ellipsoid(0.15, 0.11, 0.12, materials.skin, 32);
  chin.position.set(0, -0.2, 0.17);
  chin.scale.x *= JAW_WIDTH[faceShape];
  jawPivot.add(chin);

  const jawCornerLeft = ellipsoid(0.1, 0.12, 0.13, materials.skin, 24);
  jawCornerLeft.position.set(-0.27 * JAW_WIDTH[faceShape], -0.1, 0.13);
  jawPivot.add(jawCornerLeft);
  const jawCornerRight = jawCornerLeft.clone();
  jawCornerRight.position.x *= -1;
  jawPivot.add(jawCornerRight);

  // Maçãs do rosto (discretas, moduladas por cheekbones)
  const cheekLeft = ellipsoid(0.13, 0.1, 0.085, materials.skin, 24);
  cheekLeft.position.set(-0.3, -0.16, 0.3);
  head.add(cheekLeft);
  const cheekRight = cheekLeft.clone();
  cheekRight.position.x *= -1;
  head.add(cheekRight);

  // Orelhas
  const earLeft = ellipsoid(0.05, 0.085, 0.055, materials.skin, 20);
  earLeft.position.set(-HEAD_X * faceW * 0.98, 0.02, 0.02);
  head.add(earLeft);
  const earRight = earLeft.clone();
  earRight.position.x *= -1;
  head.add(earRight);

  // Nariz
  const nose = ellipsoid(0.045, 0.085, 0.05, materials.skin, 24);
  nose.position.set(0, -0.03, 0.495);
  nose.scale.x *= 0.8 + appearance.features.noseWidth * 0.6;
  head.add(nose);

  // Olhos
  const white = new THREE.MeshStandardMaterial({ color: 0xf7f2ec, roughness: 0.22, metalness: 0 });
  const pupil = new THREE.MeshBasicMaterial({ color: 0x08080b });
  const highlight = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeLeft = buildEye(config, materials.skin, white, materials.iris, pupil, highlight, -0.225);
  const eyeRight = buildEye(config, materials.skin, white, materials.iris, pupil, highlight, 0.225);
  head.add(eyeLeft.group, eyeRight.group);

  // Sobrancelhas
  const browLeft = ellipsoid(0.09, 0.016, 0.026, materials.brow, 20);
  browLeft.position.set(-0.235, BASE.browY, BASE.browZ);
  browLeft.rotation.z = BASE.browRot;
  head.add(browLeft);
  const browRight = browLeft.clone();
  browRight.position.x = 0.235;
  browRight.rotation.z = -BASE.browRot;
  head.add(browRight);

  // Boca
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.305, BASE.mouthZ);
  head.add(mouth);

  const innerMouth = ellipsoid(0.1, 0.013, 0.03, new THREE.MeshStandardMaterial({ color: 0x3d1620, roughness: 0.9 }));
  mouth.add(innerMouth);

  const teeth = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.012, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xf4f0ea, roughness: 0.3 }),
  );
  teeth.position.set(0, 0.012, 0.012);
  mouth.add(teeth);

  const upperLip = ellipsoid(0.115, 0.023, 0.036, materials.lips, 32);
  upperLip.position.set(0, BASE.upperLipY, 0.012);
  mouth.add(upperLip);

  const lowerLip = ellipsoid(0.108, 0.026, 0.036, materials.lips, 32);
  lowerLip.position.set(0, BASE.lowerLipY, 0.012);
  mouth.add(lowerLip);

  // Cabelo e acessórios
  const hair = buildHair(config, materials.hair);
  head.add(hair);
  const accessory = buildAccessory(config, new THREE.MeshStandardMaterial({ color: 0xcfd3db, metalness: 0.85, roughness: 0.25 }), 0.11);
  head.add(accessory);

  // Pescoço e tronco
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.185, 0.42, 24), materials.skin);
  neck.position.set(0, -0.9, 0.02);
  root.add(neck);

  const torso = ellipsoid(0.8, 0.46, 0.44, materials.clothing, 40);
  torso.position.set(0, -1.34, 0);
  root.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 12, 32), materials.clothing);
  collar.position.set(0, -1.1, 0.02);
  collar.rotation.x = Math.PI / 2.2;
  root.add(collar);

  return {
    root,
    head,
    jawPivot,
    eyeLeft,
    eyeRight,
    browLeft,
    browRight,
    mouth,
    innerMouth,
    upperLip,
    lowerLip,
    teeth,
    hair,
    accessory,
    torso,
    materials,
  };
}

function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else if (material) material.dispose();
  });
}

/**
 * Cena 3D do avatar (WebGL/Three.js).
 * O rig é paramétrico: aparência vem de AvatarConfig e a pose de FacePose a cada quadro.
 */
export class AvatarScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private rig: Rig;
  private config: AvatarConfig;
  private currentStructure = '';
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, config: AvatarConfig) {
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.camera.position.set(0, 0.05, 4.75);
    this.camera.lookAt(0, -0.22, 0);

    this.scene.add(new THREE.HemisphereLight(0xd8e4ff, 0x2a2118, 0.7));
    const key = new THREE.DirectionalLight(0xfff4e6, 2.3);
    key.position.set(1.6, 2.4, 3.4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb8ff, 0.7);
    fill.position.set(-2.6, 0.6, 1.8);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x7fe6ff, 1.1);
    rim.position.set(-1.2, 1.4, -3.2);
    this.scene.add(rim);

    this.rig = buildRig(config);
    this.currentStructure = structureKey(config);
    this.scene.add(this.rig.root);
  }

  setConfig(config: AvatarConfig): void {
    if (this.disposed) return;
    this.config = config;
    const nextStructure = structureKey(config);
    if (nextStructure !== this.currentStructure) {
      this.scene.remove(this.rig.root);
      disposeObject(this.rig.root);
      this.rig = buildRig(config);
      this.currentStructure = nextStructure;
      this.scene.add(this.rig.root);
      return;
    }
    this.applyConfig();
  }

  private applyConfig(): void {
    const appearance = this.config.appearance;
    const faceW = FACE_WIDTH[appearance.faceShape];
    const faceH = FACE_HEIGHT[appearance.faceShape];

    this.rig.materials.skin.color.set(appearance.skinTone);
    this.rig.materials.skin.roughness = 0.46 + (appearance.age - 18) / 260;
    this.rig.materials.hair.color.set(appearance.hair.color);
    this.rig.materials.brow.color.set(shade(appearance.hair.color, -0.04));
    this.rig.materials.clothing.color.set(appearance.clothing.color);
    this.rig.materials.iris.color.set(appearance.eyeColor);

    const skull = this.rig.head.children[0] as THREE.Mesh;
    skull.scale.set(HEAD_X * faceW, HEAD_Y * faceH, HEAD_Z);

    const thickness = 0.75 + appearance.features.browThickness * 0.9;
    this.rig.browLeft.scale.set(0.085, 0.014 * thickness, 0.024);
    this.rig.browRight.scale.copy(this.rig.browLeft.scale);

    this.rig.hair.visible = appearance.hair.style !== 'bald';
  }

  resize(width: number, height: number): void {
    if (this.disposed || width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setPose(pose: FacePose, expressivity = 0.6): void {
    if (this.disposed) return;
    const rig = this.rig;

    rig.head.rotation.set(pose.headTiltX, pose.headTiltY, pose.headTiltZ);
    rig.head.position.y = 0.008 + pose.breath * 0.006 + pose.nod * 0.008;
    rig.head.position.x = pose.headTiltY * 0.12;

    rig.jawPivot.rotation.x = pose.jawOpen * 0.2;
    rig.jawPivot.position.y = BASE.jawPivotY - pose.jawOpen * 0.018;

    for (const eye of [rig.eyeLeft, rig.eyeRight]) {
      eye.group.rotation.set(-pose.gazeY * 0.24, pose.gazeX * 0.34, 0, 'YXZ');
      eye.upperLid.rotation.x = -0.14 + pose.blink * 1.66;
      eye.lowerLid.rotation.x = -pose.eyeSquint * 0.38 + pose.eyeWide * 0.08;
    }

    rig.browLeft.position.y = BASE.browY + pose.browRaise * 0.038 - pose.browFurrow * 0.012;
    rig.browRight.position.y = rig.browLeft.position.y;
    rig.browLeft.rotation.z = BASE.browRot - pose.browInnerUp * 0.24 + pose.browFurrow * 0.2;
    rig.browRight.rotation.z = -BASE.browRot + pose.browInnerUp * 0.24 - pose.browFurrow * 0.2;

    rig.mouth.scale.x = 1 + pose.mouthWide * 0.28 - pose.mouthRound * 0.2;
    rig.mouth.scale.y = 1 + pose.mouthRound * 0.05;
    rig.mouth.scale.z = 1 + pose.mouthRound * 0.24;

    rig.innerMouth.scale.set(0.1 * (1 + pose.mouthWide * 0.24), 0.013 + pose.jawOpen * 0.052, 0.03);
    rig.innerMouth.position.y = -0.004 - pose.jawOpen * 0.014;

    rig.upperLip.position.y = BASE.upperLipY - pose.lipPress * 0.012 + pose.smile * 0.004;
    rig.lowerLip.position.y = BASE.lowerLipY - pose.jawOpen * 0.046 + pose.lipPress * 0.012 + pose.smile * 0.004;
    rig.upperLip.rotation.z = pose.smile * 0.1;
    rig.lowerLip.rotation.z = pose.smile * 0.14;
    rig.mouth.position.y = BASE.mouthY + pose.smile * 0.02;

    rig.teeth.visible = pose.jawOpen > 0.06;
    rig.teeth.scale.y = 0.6 + pose.jawOpen * 2.2;
    rig.teeth.position.y = 0.012 - pose.jawOpen * 0.016;

    rig.torso.scale.y = 0.46 * (1 + pose.breath * 0.008);
    rig.head.rotation.z += pose.nod * 0.01;

    void expressivity;
  }

  render(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeObject(this.scene);
    this.renderer.dispose();
  }

  get configRef(): AvatarConfig {
    return this.config;
  }
}

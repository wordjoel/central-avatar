import type { PortraitCalibration, PortraitPreset } from '@shared/portraits';
import type { FacePose } from '../pose';

/**
 * Máximo de pontos de deformação enviados à GPU por quadro.
 * Precisa ser igual ao `MAX` declarado no shader.
 */
export const MAX_WARP_POINTS = 22;

export interface WarpPoint {
  /** Centro do campo, em uv da textura (0..1, y para cima). */
  x: number;
  y: number;
  /** Raio de influência em uv. */
  radius: number;
  /** Deslocamento aplicado no centro do campo, em uv. */
  dx: number;
  dy: number;
}

/** Janela de textura exibida no palco, calculada a partir da proporção do palco. */
export interface TextureWindow {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  /** Proporção (largura/altura) do painel desenhado. */
  panelAspect: number;
}

/** Proporção fixa do painel do retrato (3:4), independente do ativo. */
export const PANEL_ASPECT = 0.75;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Traduz a pose facial em pontos de deformação radial.
 * Função pura: mesma pose + calibração = mesmos pontos (por isso é testável fora do WebGL).
 * Toda a geometria é calculada em uv da textura, com y para cima.
 *
 * Pálpebra e cavidade bucal não passam por aqui: são sintetizadas no shader a partir de
 * `calibration` + `pose.blink` / `pose.jawOpen`, porque arrastar pixels sozinho apenas
 * borraria a região em vez de abrir a boca ou fechar o olho.
 */
export function warpPoints(pose: FacePose, calibration: PortraitCalibration): WarpPoint[] {
  const { faceX, eyeY, browY, mouthY, chinY, eyeOffsetX, mouthHalfWidth, jawHalfWidth, eyeRadius } = calibration;
  const jawOpen = Math.max(0, finite(pose.jawOpen));
  // 0.12 é a largura de repouso do modelo de pose: só o excedente deforma o retrato.
  const wide = Math.max(0, finite(pose.mouthWide) - 0.12);
  const round = Math.max(0, finite(pose.mouthRound));
  const press = Math.max(0, finite(pose.lipPress));
  const smileUp = Math.max(0, finite(pose.smile));
  const smileDown = Math.max(0, -finite(pose.smile));
  const browRaise = finite(pose.browRaise);
  const browInnerUp = Math.max(0, finite(pose.browInnerUp));
  const browFurrow = Math.max(0, finite(pose.browFurrow));
  const squint = Math.max(0, finite(pose.eyeSquint));
  const eyeWide = Math.max(0, finite(pose.eyeWide));
  const gazeX = clamp(finite(pose.gazeX), -1, 1);
  const gazeY = clamp(finite(pose.gazeY), -1, 1);

  const points: WarpPoint[] = [];
  /** y recebido com origem no topo (como na imagem) e convertido para uv do WebGL. */
  const push = (x: number, yFromTop: number, radius: number, dx: number, dy: number): void => {
    points.push({ x, y: 1 - yFromTop, radius: Math.max(0.0015, radius), dx, dy });
  };

  // 1. Cabeça inteira: paralaxe sutil de yaw/pitch/nod. Cabelo e corpo ficam parados
  //    enquanto o rosto se desloca — é o que dá sensação de volume.
  push(
    faceX,
    (eyeY + chinY) / 2,
    0.42,
    finite(pose.headTiltY) * 0.009,
    finite(pose.headTiltX) * 0.010 + finite(pose.nod) * 0.005,
  );

  // 2. Queixo e lábio inferior: acompanham a abertura. Amplitude pequena de propósito:
  //    a abertura real vem do morph com a variante de boca aberta; o warp só dá volume.
  push(faceX, chinY - 0.004, (chinY - mouthY) * 0.8, 0, -(jawOpen * 0.014));
  push(
    faceX,
    mouthY + mouthHalfWidth * 0.3,
    mouthHalfWidth * 0.9,
    0,
    -(jawOpen * 0.011) + press * 0.004 - round * 0.006,
  );

  // 3. Cantos da mandíbula acompanham a abertura.
  push(faceX - jawHalfWidth * 0.82, mouthY + 0.03, jawHalfWidth * 0.7, -jawOpen * 0.004, jawOpen * 0.007);
  push(faceX + jawHalfWidth * 0.82, mouthY + 0.03, jawHalfWidth * 0.7, jawOpen * 0.004, jawOpen * 0.007);

  // 4. Lábio superior: sobe ao abrir e se aproxima no bico.
  push(
    faceX,
    mouthY - mouthHalfWidth * 0.22,
    mouthHalfWidth * 0.62,
    0,
    jawOpen * 0.007 - press * 0.004 + round * 0.006,
  );

  // 5. Cantos da boca: largura, sorriso e arredondamento.
  const cornerDx = -(wide * 0.014 + smileUp * 0.011 + smileDown * 0.006) + round * 0.014;
  const cornerDy = smileUp * 0.010 + wide * 0.004 - smileDown * 0.007 + jawOpen * 0.002;
  push(faceX - mouthHalfWidth, mouthY + 0.002, mouthHalfWidth * 0.85, cornerDx, cornerDy);
  push(faceX + mouthHalfWidth, mouthY + 0.002, mouthHalfWidth * 0.85, -cornerDx, cornerDy);

  // 6. Íris: micro-sacadas e leve achatamento do olho ao sorrir/abrir muito.
  for (const sign of [-1, 1] as const) {
    push(
      faceX + sign * eyeOffsetX,
      eyeY,
      eyeRadius * 0.46,
      gazeX * eyeRadius * 0.26,
      -gazeY * eyeRadius * 0.2,
    );
    push(
      faceX + sign * eyeOffsetX,
      eyeY + eyeRadius * 0.75,
      eyeRadius * 0.8,
      0,
      squint * eyeRadius * 0.16 - eyeWide * eyeRadius * 0.08,
    );
  }

  // 7. Sobrancelhas: elevação, aproximação e franzido.
  for (const sign of [-1, 1] as const) {
    push(
      faceX + sign * eyeOffsetX * 1.05,
      browY,
      eyeRadius * 1.55,
      -sign * browFurrow * 0.003,
      browRaise * 0.009 + browInnerUp * 0.003,
    );
    push(
      faceX + sign * eyeOffsetX * 0.45,
      browY + 0.003,
      eyeRadius * 1.05,
      -sign * browFurrow * 0.007,
      browInnerUp * 0.013 - browFurrow * 0.006,
    );
  }

  return points.slice(0, MAX_WARP_POINTS);
}

/** Profundidade da cavidade bucal desenhada pelo shader (0 = boca fechada). */
export function mouthOpenAmount(pose: FacePose): number {
  const open = Math.max(0, finite(pose.jawOpen));
  const round = Math.max(0, finite(pose.mouthRound));
  return clamp(open * 0.92 + round * 0.08, 0, 0.95);
}

/**
 * Janela de textura exibida no palco: mantém as proporções do retrato e enquadra o rosto.
 * O painel tem proporção fixa (3:4), ancorado no centro do rosto.
 */
export function textureWindow(preset: PortraitPreset): TextureWindow {
  const zoom = clamp(preset.calibration.frameScale, 1, 2.5);
  const scaleY = 1 / zoom;
  const scaleX = Math.min(1, (PANEL_ASPECT * scaleY) / preset.aspect);
  const offsetX = clamp(preset.calibration.faceX - scaleX / 2, 0, Math.max(0, 1 - scaleX));
  const offsetY = clamp(1 - preset.calibration.frameFocusY - scaleY / 2, 0, Math.max(0, 1 - scaleY));
  return { scaleX, scaleY, offsetX, offsetY, panelAspect: PANEL_ASPECT };
}

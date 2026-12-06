import type { Presentation } from './types';

/**
 * Calibração facial de um retrato: âncoras normalizadas (0..1) medidas na imagem,
 * com origem no canto superior esquerdo. É o que permite deformar a boca, os olhos
 * e as sobrancelhas sem detecção automática de pontos faciais.
 *
 * As âncoras de olhos e boca foram medidas da diferença entre o retrato de repouso e
 * as variantes aberta/fechada (procedimento em docs/PHOTOREAL-AVATAR.md), não a olho.
 */
export interface PortraitCalibration {
  /** Centro horizontal do rosto. */
  faceX: number;
  /** Linha dos olhos. */
  eyeY: number;
  /** Linha das sobrancelhas. */
  browY: number;
  /** Linha da boca fechada. */
  mouthY: number;
  /** Base do queixo. */
  chinY: number;
  /** Meia-distância entre os centros dos olhos. */
  eyeOffsetX: number;
  /** Meia-largura da boca. */
  mouthHalfWidth: number;
  /** Meia-largura da mandíbula. */
  jawHalfWidth: number;
  /** Raio aproximado do olho. */
  eyeRadius: number;
  /** Centro vertical do enquadramento (0..1). */
  frameFocusY: number;
  /** Zoom do enquadramento: 1 = retrato inteiro, 1.5 = rosto maior. */
  frameScale: number;
}

export interface PortraitPreset {
  id: string;
  label: string;
  src: string;
  /** Variantes do MESMO retrato, pixel-alinhadas com `src` (morph na GPU). */
  variants: {
    /** Boca aberta como se falasse "ah". */
    open: string;
    /** Olhos fechados. */
    closed: string;
  };
  presentation: Presentation;
  description: string;
  /** Origem do ativo. Todo retrato precisa ser próprio do projeto. */
  credit: string;
  /** Proporção da imagem (largura / altura). */
  aspect: number;
  calibration: PortraitCalibration;
}

/**
 * Biblioteca de retratos originais do projeto, gerados para este produto.
 * Nenhum ativo de terceiros é usado aqui.
 */
export const PORTRAIT_PRESETS: PortraitPreset[] = [
  {
    id: 'kenji',
    label: 'Kenji · orientador clínico',
    src: '/portraits/clinical.jpg',
    variants: { open: '/portraits/clinical-open.jpg', closed: '/portraits/clinical-closed.jpg' },
    presentation: 'masculine',
    description: 'Jaleco branco, ambiente clínico claro, tom tranquilo e preciso.',
    credit: 'Retrato original gerado para o Central ON Avatar.',
    aspect: 880 / 1184,
    calibration: {
      faceX: 0.488,
      eyeY: 0.33,
      browY: 0.298,
      mouthY: 0.475,
      chinY: 0.553,
      eyeOffsetX: 0.093,
      mouthHalfWidth: 0.095,
      jawHalfWidth: 0.15,
      eyeRadius: 0.034,
      frameFocusY: 0.33,
      frameScale: 1.32,
    },
  },
  {
    id: 'iris',
    label: 'Íris · atendimento',
    src: '/portraits/copper.jpg',
    variants: { open: '/portraits/copper-open.jpg', closed: '/portraits/copper-closed.jpg' },
    presentation: 'feminine',
    description: 'Cabelo ruivo cacheado, luz natural quente, presença acolhedora.',
    credit: 'Retrato original gerado para o Central ON Avatar.',
    aspect: 880 / 1184,
    calibration: {
      faceX: 0.503,
      eyeY: 0.27,
      browY: 0.234,
      mouthY: 0.392,
      chinY: 0.465,
      eyeOffsetX: 0.08,
      mouthHalfWidth: 0.066,
      jawHalfWidth: 0.118,
      eyeRadius: 0.032,
      frameFocusY: 0.29,
      frameScale: 1.38,
    },
  },
  {
    id: 'naia',
    label: 'Naia · relacionamento',
    src: '/portraits/noir.jpg',
    variants: { open: '/portraits/noir-open.jpg', closed: '/portraits/noir-closed.jpg' },
    presentation: 'feminine',
    description: 'Estúdio escuro, cachos volumosos, postura serena e confiante.',
    credit: 'Retrato original gerado para o Central ON Avatar.',
    aspect: 880 / 1184,
    calibration: {
      faceX: 0.5,
      eyeY: 0.33,
      browY: 0.297,
      mouthY: 0.489,
      chinY: 0.557,
      eyeOffsetX: 0.099,
      mouthHalfWidth: 0.068,
      jawHalfWidth: 0.158,
      eyeRadius: 0.035,
      frameFocusY: 0.32,
      frameScale: 1.34,
    },
  },
];

/** Aceita id ou caminho e devolve o preset correspondente. */
export function findPortraitPreset(idOrSrc: string | null | undefined): PortraitPreset | null {
  if (!idOrSrc) return null;
  return PORTRAIT_PRESETS.find((preset) => preset.id === idOrSrc || preset.src === idOrSrc) ?? null;
}

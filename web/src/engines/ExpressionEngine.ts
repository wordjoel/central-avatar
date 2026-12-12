import type { Emotion } from '@shared/types';

/**
 * ExpressionEngine único (Fase 2).
 *
 * Conceitos extraídos dos engines órfãos de C:\Users\wordi\central-on-avatar
 * (facialExpressionEngine: mapa de aliases de nomes de expressão PT/EN;
 * emotionEngine: intensidade contínua por emoção) reimplementados sobre o
 * domínio real do projeto — sem copiar código.
 *
 * Entrada:  { emotion: 'happy', intensity: 0.8 }
 * Saída:    pesos por emoção (Record<Emotion, number>) consumidos por
 *           `computeExpressionPose` (web/src/avatar/pose.ts) via animator.
 * A intensidade mistura a emoção alvo com `neutral` (0 = neutro, 1 = plena).
 */

export interface ExpressionInput {
  emotion: string;
  /** 0..1 (valores fora da faixa são clampados). */
  intensity: number;
}

/** Nomes legados/PT/EN aceitos como entrada, mapeados para o domínio Emotion. */
const ALIASES: Record<string, Emotion> = {
  neutral: 'neutral',
  happy: 'happy',
  joy: 'happy',
  alegria: 'happy',
  reconhecimento: 'happy',
  greeting: 'happy',
  surprise: 'surprise',
  surpresa: 'surprise',
  doubt: 'doubt',
  duvida: 'doubt',
  dúvida: 'doubt',
  attention: 'attention',
  atencao: 'attention',
  atenção: 'attention',
  concentracao: 'attention',
  concentração: 'attention',
  empatia: 'attention',
  sad: 'sad',
  sadness: 'sad',
  tristeza: 'sad',
  farewell: 'neutral',
  despedida: 'neutral',
};

export function resolveEmotion(name: string): Emotion {
  return ALIASES[name.trim().toLowerCase()] ?? 'neutral';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Pesos normalizados: alvo = intensity, neutral = restante. */
export function evaluateExpression(input: ExpressionInput): Record<Emotion, number> {
  const emotion = resolveEmotion(input.emotion);
  const intensity = clamp01(input.intensity);
  const weights: Record<Emotion, number> = {
    neutral: 0,
    happy: 0,
    surprise: 0,
    doubt: 0,
    attention: 0,
    sad: 0,
  };
  if (emotion === 'neutral') {
    weights.neutral = 1;
    return weights;
  }
  weights[emotion] = intensity;
  weights.neutral = 1 - intensity;
  return weights;
}

/**
 * Mistura linear entre dois conjuntos de pesos (transições suaves).
 * `t` = peso de `b` (0..1, clampado).
 */
export function blendWeights(
  a: Record<Emotion, number>,
  b: Record<Emotion, number>,
  t: number,
): Record<Emotion, number> {
  const mix = clamp01(t);
  const keys = Object.keys(a) as Emotion[];
  const out = { ...a };
  for (const key of keys) {
    out[key] = a[key] * (1 - mix) + (b[key] ?? 0) * mix;
  }
  return out;
}

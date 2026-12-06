import type { Emotion } from '@shared/types';

const EMOTIONS: Emotion[] = ['neutral', 'happy', 'surprise', 'doubt', 'attention', 'sad'];

export function emptyWeights(): Record<Emotion, number> {
  return { neutral: 0, happy: 0, surprise: 0, doubt: 0, attention: 0, sad: 0 };
}

/** Pesos normalizados (somam 1) para a emoção dominante informada. */
export function expressionWeightsFor(emotion: Emotion): Record<Emotion, number> {
  const weights = emptyWeights();
  const key = EMOTIONS.includes(emotion) ? emotion : 'neutral';
  weights[key] = 1;
  return weights;
}

export { EMOTIONS };

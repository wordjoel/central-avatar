import type { Emotion } from '../../../shared/types';

const ALLOWED: Emotion[] = ['neutral', 'happy', 'surprise', 'doubt', 'attention', 'sad'];

export function normalizeEmotion(value: unknown): Emotion | null {
  return typeof value === 'string' && (ALLOWED as string[]).includes(value) ? (value as Emotion) : null;
}

/**
 * Heurística determinística usada quando o provedor não informa emoção.
 * É conservadora: prefere "attention" a inventar entusiasmo.
 */
export function inferEmotion(text: string): Emotion {
  const lower = text.toLowerCase();
  if (/\b(desculpe|sinto muito|lamento|infelizmente)\b/.test(lower)) return 'sad';
  if (/\b(talvez|não sei|nao sei|não tenho certeza|nao tenho certeza|não entendi)\b/.test(lower)) return 'doubt';
  if (/[?]/.test(lower)) return 'attention';
  if (/\b(ótimo|otimo|perfeito|adorei|que bom|parabéns|parabens|claro|com certeza)\b/.test(lower)) return 'happy';
  if (/!{1,}/.test(text)) return 'happy';
  return 'neutral';
}

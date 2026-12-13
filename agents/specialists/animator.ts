/**
 * Especialista em animação (Fase 4): decide a emoção e monta os parâmetros
 * do lip sync a partir da fala. Funções puras/validadoras — a execução real
 * é a ferramenta MCP `animate_avatar_lipsync` (Fase 3 via API interna).
 */
export type AnimationEmotion = 'neutral' | 'happy';

const HAPPY_PATTERN = /bem[- ]vindo|welcome|ol[áa]|bom dia|boa tarde|boa noite|obrigad|prazer/i;

/** Saudação/acolhimento → happy; o resto → neutral (honesto, sem inventar). */
export function pickEmotion(speech: string): AnimationEmotion {
  return HAPPY_PATTERN.test(speech) ? 'happy' : 'neutral';
}

export interface AnimationParams {
  avatar_id: string;
  audio_base64: string;
  emotion: AnimationEmotion;
}

export function buildAnimationParams(input: {
  avatarId: string;
  audioBase64: string;
  speech: string;
}): AnimationParams {
  if (!input.avatarId.trim()) {
    throw new Error('buildAnimationParams: avatarId vazio — salve/gere o avatar antes de animar.');
  }
  if (!input.audioBase64.trim()) {
    throw new Error('buildAnimationParams: áudio vazio — sintetize a fala (TTS) antes de animar.');
  }
  return {
    avatar_id: input.avatarId,
    audio_base64: input.audioBase64,
    emotion: pickEmotion(input.speech),
  };
}

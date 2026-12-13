import { buildAnimationParams, pickEmotion, type AnimationParams } from './animator';
import {
  buildGenerationPrompt,
  extractAppearance,
  extractRole,
  suggestAvatarName,
  type CharacterTraits,
} from './character_generator';
import type { OcrResult } from '../../packages/api-contracts/src/index';

export interface VisionAnalysis {
  /** Texto completo reunido, linha por linha. */
  summary: string;
  /** Dosagem detectada (ex.: "500 mg"), se houver. */
  dosage: string | null;
  /** Linha mais provável de ser o nome do produto (maior confiança longa). */
  productHint: string | null;
  /** Sugestão de prompt de geração derivada SOMENTE do texto lido. */
  promptSuggestion: string;
}

/**
 * Especialista de visão (Fase 4): interpreta o resultado do OCR em texto
 * estruturado útil (produto, dosagem) sem inventar nada além do lido.
 */
export function analyzeOcr(texts: OcrResult[]): VisionAnalysis {
  const summary = texts.map((entry) => entry.text).join('\n');
  const dosageMatch = summary.match(/\d+(?:[.,]\d+)?\s*mg\b/i);
  const candidate = [...texts]
    .filter((entry) => entry.text.trim().length >= 4)
    .sort((a, b) => b.confidence - a.confidence)[0];
  const productHint = candidate ? candidate.text.trim() : null;
  const promptSuggestion = productHint
    ? `fotografia de embalagem de produto farmacêutico com o texto legível "${productHint}"${dosageMatch ? `, dosagem ${dosageMatch[0]}` : ''}, luz natural, foco nítido`
    : 'fotografia de embalagem de produto farmacêutico, luz natural, foco nítido';
  return { summary, dosage: dosageMatch ? dosageMatch[0] : null, productHint, promptSuggestion };
}

export { buildAnimationParams, pickEmotion };
export type { AnimationParams, CharacterTraits };
export { buildGenerationPrompt, extractAppearance, extractRole, suggestAvatarName };

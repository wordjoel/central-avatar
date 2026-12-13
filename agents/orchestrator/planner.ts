import {
  buildGenerationPrompt,
  extractAppearance,
  extractRole,
  suggestAvatarName,
  type CharacterTraits,
} from '../specialists/character_generator';
import { pickEmotion } from '../specialists/animator';

/**
 * Planner do orquestrador (Fase 4) — função pura e testável que transforma
 * um comando em linguagem natural em uma sequência ordenada de ferramentas.
 *
 * Ordem com fala: generate_avatar → save_generated_avatar → tts → animate.
 * O salvamento ocorre logo após gerar porque `animate_avatar_lipsync`
 * trabalha sobre um avatar_id da biblioteca; persistir cedo também garante
 * que a imagem não se perca se o TTS/animação falhar.
 */
export type ToolName =
  | 'generate_avatar'
  | 'save_generated_avatar'
  | 'tts'
  | 'animate_avatar_lipsync'
  | 'read_product_label';

export interface PlanStep {
  tool: ToolName;
  reason: string;
  params: Record<string, unknown>;
}

export interface PlannerContext {
  lastAvatarId?: string;
}

/** Fala entre aspas ("..." ou '...') ou após "dizer/diga" sem aspas. */
export function extractSpeech(command: string): string | null {
  const quoted = command.match(/"([^"]{2,300})"|“([^”]{2,300})”|'([^']{2,300})'/);
  const fromQuotes = quoted?.[1] ?? quoted?.[2] ?? quoted?.[3];
  if (fromQuotes?.trim()) return fromQuotes.trim();
  const afterSay = command.match(/(?:dizer|diga|say|tell)\s*[:\-]?\s+(.{2,300})$/i);
  const speech = afterSay?.[1]?.trim().replace(/[.\s]+$/, '');
  return speech && speech.length >= 2 ? speech : null;
}

/** Idade ("30 anos", "30-year-old") e gênero ("concierge" feminino por papel/contexto). */
export function extractTraits(command: string): CharacterTraits {
  const ageMatch = command.match(/(\d{1,3})\s*(?:anos|years?\s*old|yo\b)/i);
  const age = ageMatch ? Number(ageMatch[1]) : undefined;
  const { role, roleEn } = extractRole(command);
  const hairMatch = APPEARANCE_HAIR_WORDS.find(([, pattern]) => pattern.test(command));
  const femaleCue = /\b(concierge|atendente|enfermeira|m[eé]dica|recepcionista|vendedora|professora|ela|garota|mulher|she|her)\b/i.test(
    command,
  );
  const maleCue = /\b(m[eé]dico|enfermeiro|vendedor|professor|ele|garoto|homem|he|his)\b/i.test(command);
  const gender = femaleCue && !maleCue ? 'woman' : maleCue && !femaleCue ? 'man' : undefined;
  const rawTraits = command
    .split(/[\s,;]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 4)
    .filter((word) => !STOP_WORDS.has(word.toLowerCase()))
    .slice(0, 12);
  return {
    age,
    gender,
    role,
    roleEn,
    hairEn: hairMatch?.[0],
    appearanceEn: extractAppearance(command),
    traits: rawTraits,
  };
}

const APPEARANCE_HAIR_WORDS: Array<[string, RegExp]> = [
  ['brown hair', /cabelos?\s+castanhos?|brown\s+hair/i],
  ['blonde hair', /cabelos?\s+louros?|blond/i],
  ['black hair', /cabelos?\s+pretos?|black\s+hair/i],
  ['red hair', /cabelos?\s+ruivos?|red\s+hair/i],
  ['curly hair', /cabelos?\s+cacheados?|curly/i],
  ['straight hair', /cabelos?\s+lisos?|straight\s+hair/i],
  ['long hair', /cabelos?\s+longos?|long\s+hair/i],
];

const STOP_WORDS = new Set([
  'crie', 'criar', 'gere', 'gerar', 'faça', 'fazer', 'dizer', 'diga', 'uma', 'com', 'para', 'que',
  'bem-vindo', 'bem-vinda', 'avatar', 'concierge', 'farmácia', 'farmacia', 'anos', 'cabelos',
]);

const CREATION_PATTERN = /\b(cri[ae]|ger[ae]|generate|create|mont[ae]|design)\b/i;

/**
 * Planeja a sequência de ferramentas para o comando.
 * - Com pedido de criação → gera + salva (+ TTS + anima se houver fala).
 * - Sem criação, com fala e avatar anterior na memória → só TTS + anima.
 * - Sem fala → só gera + salva.
 */
export function planCommand(command: string, context: PlannerContext = {}): PlanStep[] {
  const speech = extractSpeech(command);
  const traits = extractTraits(command);
  const wantsCreation = CREATION_PATTERN.test(command);
  const reuseAvatarId = !wantsCreation && speech && context.lastAvatarId ? context.lastAvatarId : undefined;

  const steps: PlanStep[] = [];
  if (!reuseAvatarId) {
    steps.push({
      tool: 'generate_avatar',
      reason: 'Preciso de um avatar: vou gerar a imagem a partir da descrição.',
      params: {
        prompt: buildGenerationPrompt(traits),
        style: 'realistic',
        traits,
      },
    });
    steps.push({
      tool: 'save_generated_avatar',
      reason: 'Vou salvar a imagem gerada na biblioteca para obter o avatar_id (base do lip sync).',
      params: {
        name: suggestAvatarName(traits),
        metadata: {
          role: traits.role,
          description: command.trim().slice(0, 500),
          traits: traits.traits,
        },
      },
    });
  } else {
    steps.push({
      tool: 'save_generated_avatar',
      reason: 'Reutilizando o avatar anterior da memória — nenhum salvamento novo é necessário.',
      params: { reuseAvatarId },
    });
  }
  if (speech) {
    steps.push({
      tool: 'tts',
      reason: `Vou sintetizar a voz com a frase: "${speech}".`,
      params: { text: speech },
    });
    steps.push({
      tool: 'animate_avatar_lipsync',
      reason: 'Vou aplicar lip sync ao avatar com o áudio sintetizado.',
      params: { emotion: pickEmotion(speech), text: speech },
    });
  }
  return steps;
}

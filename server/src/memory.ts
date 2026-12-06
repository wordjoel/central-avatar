import type { AvatarConfig, ChatMessage } from '../../shared/types';

const DEFAULT_CHAR_BUDGET = 6000;

const LANGUAGE_NAMES: Record<string, string> = {
  'pt-BR': 'português brasileiro',
  'en-US': 'inglês',
  'es-ES': 'espanhol',
  'fr-FR': 'francês',
};

export interface ContextBundle {
  systemPrompt: string;
  messages: ChatMessage[];
  facts: string[];
}

/**
 * Memória de curto prazo: extrai fatos estáveis que o usuário declarou.
 * Deliberadamente conservadora — guarda no máximo 6 fatos, sem PII sensível.
 */
export function extractFacts(messages: ChatMessage[]): string[] {
  const facts: string[] = [];
  const patterns: Array<{ re: RegExp; build: (match: RegExpMatchArray) => string }> = [
    { re: /meu nome (?:é|e|eh)\s+([A-Za-zÀ-ÿ]{2,30})/i, build: (m) => `O nome do usuário é ${m[1]}.` },
    { re: /(?:me chamo|pode me chamar de)\s+([A-Za-zÀ-ÿ]{2,30})/i, build: (m) => `O usuário prefere ser chamado de ${m[1]}.` },
    { re: /trabalho (?:com|na|no|em)\s+([^.,!?\n]{3,40})/i, build: (m) => `O usuário trabalha com ${m[1].trim()}.` },
    { re: /(?:meu|minha) (?:empresa|companhia) (?:é|e|chama)\s+([^.,!?\n]{2,40})/i, build: (m) => `A empresa do usuário é ${m[1].trim()}.` },
    { re: /prefiro (?:que você )?(?:fale|responda|use)\s+([^.,!?\n]{3,40})/i, build: (m) => `O usuário prefere ${m[1].trim()}.` },
  ];

  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const { re, build } of patterns) {
      const match = message.content.match(re);
      if (!match) continue;
      const fact = build(match);
      if (!facts.includes(fact)) facts.push(fact);
    }
  }

  return facts.slice(-6);
}

export function systemPromptFor(avatar: AvatarConfig, facts: string[]): string {
  const language = LANGUAGE_NAMES[avatar.voice.language] ?? 'português brasileiro';
  const rules = [
    'Responda sempre em frases curtas e faladas (no máximo 3 frases).',
    'Não use markdown, listas, emojis nem blocos de código na fala.',
    'Se não souber algo, diga com clareza que não sabe.',
    'Nunca invente dados pessoais do usuário.',
  ];
  return [
    `Você é ${avatar.name}, ${avatar.personality.role}.`,
    `Idioma de trabalho: ${language}. Tom: ${avatar.personality.tone}. Expressividade: ${avatar.personality.expressivity.toFixed(2)}.`,
    avatar.personality.instructions ? `Instruções do operador: ${avatar.personality.instructions}` : '',
    facts.length > 0 ? `Memória da conversa:\n- ${facts.join('\n- ')}` : '',
    rules.map((rule) => `- ${rule}`).join('\n'),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Monta o contexto enviado ao orquestrador respeitando um orçamento de caracteres,
 * mantendo sempre as mensagens mais recentes.
 */
export function buildContext(
  conversation: { messages: ChatMessage[] },
  avatar: AvatarConfig,
  charBudget: number = DEFAULT_CHAR_BUDGET,
): ContextBundle {
  const history = conversation.messages.filter((message) => message.role !== 'system');
  const facts = extractFacts(history);
  const selected: ChatMessage[] = [];
  let used = 0;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const message = history[i];
    const cost = message.content.length + 16;
    if (selected.length > 0 && used + cost > charBudget) break;
    selected.unshift(message);
    used += cost;
  }

  return { systemPrompt: systemPromptFor(avatar, facts), messages: selected, facts };
}

export { DEFAULT_CHAR_BUDGET };

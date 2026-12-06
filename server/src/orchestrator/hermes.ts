import type { Emotion, ProviderStatus } from '../../../shared/types';
import { config } from '../config';
import { toolSpecs } from '../tools/registry';
import { inferEmotion, normalizeEmotion } from './emotion';
import type { Orchestrator, OrchestratorInput, OrchestratorOutput } from './types';

export class HermesError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = 'hermes_error') {
    super(message);
    this.name = 'HermesError';
    this.status = status;
    this.code = code;
  }
}

/**
 * O Hermes é acessado por HTTP com o contrato descrito em docs/HERMES-CONTRACT.md.
 * Nenhum endpoint é presumido: URL base e caminho vêm de configuração.
 * O formato da resposta é tolerado em algumas variações comuns (ver extractReply),
 * porque o contrato ainda não está congelado pelo time do Hermes.
 */
export function extractReply(payload: unknown): { reply: string; emotion: Emotion | null } {
  if (typeof payload === 'string' && payload.trim() !== '') {
    return { reply: payload.trim(), emotion: null };
  }
  if (!payload || typeof payload !== 'object') {
    throw new HermesError('Resposta do Hermes não é um objeto JSON.', 502, 'hermes_bad_payload');
  }

  const data = payload as Record<string, unknown>;
  const candidates: unknown[] = [
    data.reply,
    data.text,
    data.output_text,
    data.content,
    typeof data.message === 'string' ? data.message : undefined,
    (data.message as Record<string, unknown> | undefined)?.content,
    Array.isArray(data.choices)
      ? (data.choices[0] as Record<string, unknown> | undefined)?.message &&
        ((data.choices[0] as Record<string, Record<string, unknown>>).message as Record<string, unknown>).content
      : undefined,
    (data.data as Record<string, unknown> | undefined)?.reply,
  ];

  const found = candidates.find((value) => typeof value === 'string' && value.trim() !== '');
  if (typeof found !== 'string') {
    throw new HermesError(
      'Resposta do Hermes sem campo de texto reconhecido (reply, content, choices[0].message.content).',
      502,
      'hermes_unrecognized_reply',
    );
  }

  return { reply: found.trim(), emotion: normalizeEmotion(data.emotion) };
}

export class HermesOrchestrator implements Orchestrator {
  readonly id = 'hermes' as const;
  readonly displayName = 'Hermes';

  describe(): ProviderStatus {
    let host: string | null = null;
    try {
      host = config.hermes.baseUrl ? new URL(config.hermes.baseUrl).host : null;
    } catch {
      host = null;
    }
    return {
      mode: 'hermes',
      hermesConfigured: true,
      hermesHost: host,
      chatPath: config.hermes.chatPath,
      model: config.hermes.model || null,
      detail: `Conectado ao Hermes em ${host ?? 'host inválido'}${config.hermes.chatPath}.`,
    };
  }

  async respond(input: OrchestratorInput): Promise<OrchestratorOutput> {
    const url = `${config.hermes.baseUrl}${config.hermes.chatPath}`;
    const payload = {
      model: config.hermes.model || undefined,
      stream: false,
      messages: [
        { role: 'system', content: input.systemPrompt },
        ...input.history.map((message) => ({ role: message.role, content: message.content })),
      ],
      language: input.language,
      session: { id: input.sessionId },
      avatar: {
        id: input.avatar.id,
        name: input.avatar.name,
        role: input.avatar.personality.role,
        tone: input.avatar.personality.tone,
        expressivity: input.avatar.personality.expressivity,
      },
      tools: toolSpecs(),
      facts: input.facts,
      metadata: { client: 'central-on-avatar', version: config.app.version },
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.hermes.apiKey ? { Authorization: `Bearer ${config.hermes.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(config.hermes.timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'falha de rede';
      throw new HermesError(`Não foi possível alcançar o Hermes: ${reason}`, 502, 'hermes_unreachable');
    }

    const rawBody = await response.text();
    if (!response.ok) {
      throw new HermesError(
        `Hermes respondeu HTTP ${response.status}: ${rawBody.slice(0, 300) || 'sem corpo'}`,
        502,
        'hermes_http_error',
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new HermesError('Hermes respondeu conteúdo que não é JSON.', 502, 'hermes_invalid_json');
    }

    const { reply, emotion } = extractReply(parsed);
    return { reply, emotion: emotion ?? inferEmotion(reply), toolCalls: [] };
  }
}

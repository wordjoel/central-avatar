import type { AvatarConfig, ChatMessage, Emotion, LanguageCode, ProviderId, ToolCallRecord } from '../../../shared/types';

export interface OrchestratorInput {
  message: string;
  avatar: AvatarConfig;
  language: LanguageCode;
  /** Histórico já recortado pelo Memory Engine (inclui a mensagem atual). */
  history: ChatMessage[];
  systemPrompt: string;
  facts: string[];
  sessionId: string;
}

export interface OrchestratorOutput {
  reply: string;
  emotion: Emotion;
  toolCalls: ToolCallRecord[];
}

export interface Orchestrator {
  readonly id: ProviderId;
  readonly displayName: string;
  respond(input: OrchestratorInput): Promise<OrchestratorOutput>;
}

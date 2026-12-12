/**
 * Contratos compartilhados entre frontend, API Gateway e orquestrador.
 * Nenhum dado sensível (chaves) trafega por estes tipos.
 */

import type { RenderProfile } from './render-profiles';

export type LanguageCode = 'pt-BR' | 'en-US' | 'es-ES' | 'fr-FR';

export type Emotion = 'neutral' | 'happy' | 'surprise' | 'doubt' | 'attention' | 'sad';

export type Presentation = 'feminine' | 'masculine' | 'neutral';

export type FaceShape = 'oval' | 'round' | 'square' | 'heart' | 'long';

export type HairStyle = 'short' | 'medium' | 'long' | 'bun' | 'curly' | 'bald';

export type ClothingStyle = 'casual' | 'formal' | 'lab' | 'sport';

export type Accessory = 'none' | 'glasses' | 'earrings' | 'glasses-earrings';

export type PersonalityTone =
  | 'acolhedor'
  | 'profissional'
  | 'animado'
  | 'calmo'
  | 'analitico';

/** Referência a um retrato da biblioteca de ativos do projeto. */
export interface PortraitRef {
  presetId: string;
  src: string;
}

export interface AvatarAppearance {
  presentation: Presentation;
  /** Idade aparente, 18–70. */
  age: number;
  faceShape: FaceShape;
  /** Cor de pele em hex (#rrggbb). */
  skinTone: string;
  /** Cor dos olhos em hex. */
  eyeColor: string;
  hair: {
    style: HairStyle;
    color: string;
  };
  features: {
    noseWidth: number;
    browThickness: number;
    jawWidth: number;
    cheekbones: number;
  };
  clothing: {
    style: ClothingStyle;
    color: string;
  };
  accessory: Accessory;
  /** Quando presente, o palco usa o motor fotorrealista em vez do rig 3D. */
  portrait: PortraitRef | null;
  /**
   * Imagem gerada por IA (Fase 3, services/generation): URL http(s) ou
   * data URI de imagem. Opcional — avatares sem este campo são os clássicos.
   */
  generatedImageUrl?: string | null;
}

export interface AvatarPersonality {
  role: string;
  tone: PersonalityTone;
  instructions: string;
  /** 0..1 — quanto o avatar se move/expressa. */
  expressivity: number;
}

export interface AvatarVoice {
  language: LanguageCode;
  /** voiceURI do motor de síntese; null = voz padrão do dispositivo. */
  voiceURI: string | null;
  gender: 'feminine' | 'masculine' | 'neutral';
  /** 0.5..1.8 */
  rate: number;
  /** 0.5..1.6 */
  pitch: number;
}

export interface AvatarConfig {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  appearance: AvatarAppearance;
  personality: AvatarPersonality;
  voice: AvatarVoice;
}

export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  at: string;
}

export type ProviderId = 'hermes' | 'local-fallback';

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  result: string;
}

export interface ChatRequest {
  avatarId: string;
  /** Reaproveita a sessão anterior; ausente = nova conversa. */
  sessionId?: string;
  message: string;
  language?: LanguageCode;
}

export interface ChatResponse {
  conversationId: string;
  reply: string;
  provider: ProviderId;
  emotion: Emotion;
  latencyMs: number;
  /** Quantas mensagens de histórico foram enviadas ao orquestrador. */
  contextMessages: number;
  toolCalls: ToolCallRecord[];
}

export interface ConversationRecord {
  id: string;
  avatarId: string;
  avatarName: string;
  language: LanguageCode;
  startedAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ProviderStatus {
  mode: ProviderId;
  hermesConfigured: boolean;
  /** Host do Hermes, nunca a chave. */
  hermesHost: string | null;
  chatPath: string | null;
  model: string | null;
  /** Explica à interface por que o modo local está ativo. */
  detail: string;
}

export interface LanguageInfo {
  code: LanguageCode;
  label: string;
  speechTag: string;
  /** Se o motor de voz do navegador cobre este idioma (verificado em runtime). */
  voiceSupport: 'verified' | 'browser-dependent';
}

export const LANGUAGES: LanguageInfo[] = [
  { code: 'pt-BR', label: 'Português (Brasil)', speechTag: 'pt-BR', voiceSupport: 'verified' },
  { code: 'en-US', label: 'English (US)', speechTag: 'en-US', voiceSupport: 'browser-dependent' },
  { code: 'es-ES', label: 'Español (ES)', speechTag: 'es-ES', voiceSupport: 'browser-dependent' },
  { code: 'fr-FR', label: 'Français (FR)', speechTag: 'fr-FR', voiceSupport: 'browser-dependent' },
];

/** Onde a síntese/rendering do avatar acontece. */
export type RendererBackend = 'client' | 'mock' | 'remote';

export type RendererTransport = 'http' | 'webrtc';

export interface RendererCapabilities {
  lipSync: boolean;
  blink: boolean;
  streaming: boolean;
  transport: RendererTransport;
}

export interface RendererStatus {
  id: string;
  label: string;
  backend: RendererBackend;
  /** Onde o trabalho acontece: navegador, servidor ou serviço externo. */
  executes: 'browser' | 'server' | 'external';
  connected: boolean;
  /** Motivo explícito quando não está pronto; null quando está. */
  reason: string | null;
  capabilities: RendererCapabilities;
  notes: string;
}

export interface RendererOverview {
  /** O que foi pedido por AVATAR_RENDERER. */
  requested: string;
  /** O que o palco realmente usa hoje. */
  effective: string;
  renderers: RendererStatus[];
  /** Perfis de modelo de referência com licença conferida: material de decisão, não integração. */
  profiles: RenderProfile[];
  detail: string;
}

export interface PipelineStage {
  id: string;
  label: string;
  owner: 'browser' | 'server';
  implementation: string;
  status: 'implemented' | 'pending';
  detail: string;
}

export interface PipelineOverview {
  stages: PipelineStage[];
  /** Eventos que o pipeline já emite hoje, com o estado de cada um. */
  events: string[];
  interruption: string;
  detail: string;
}

export interface RuntimeInfo {
  appName: string;
  version: string;
  node: string;
  uptimeSeconds: number;
  avatars: number;
  conversations: number;
  messages: number;
  provider: ProviderStatus;
  renderer: { requested: string; effective: string; connected: boolean; detail: string };
  /** Recursos que exigem configuração externa. */
  capabilities: {
    stt: 'browser-webspeech';
    tts: 'browser-webspeech';
    streaming: 'not-implemented';
    memory: 'file-json';
  };
}

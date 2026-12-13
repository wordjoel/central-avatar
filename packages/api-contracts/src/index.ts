/**
 * Contratos públicos da API do Central ON Avatar (Fase 2).
 *
 * Fonte única de tipos para frontend (web/) e backend (server/).
 * Os tipos de domínio vivem em `shared/types.ts` (usados por todo o app);
 * este pacote os reexporta e adiciona os contratos por rota (request/response),
 * para que web e server importem daqui em vez de reassumirem formatos.
 *
 * Rotas de geração/animação/OCR são tipos da Fase 3 — declarados aqui como
 * contrato futuro, sem implementação nesta fase.
 */

export * from '../../../shared/types';
export type { RenderProfile, RenderProfileId, CommercialUse } from '../../../shared/render-profiles';

/** Rotas públicas da API (prefixo `/api` aplicado pelo app e pelo proxy do Vite). */
export const API_ROUTES = {
  health: '/health',
  runtime: '/runtime',
  provider: '/provider',
  languages: '/languages',
  renderers: '/renderers',
  pipeline: '/pipeline',
  avatars: '/avatars',
  chat: '/chat',
  conversations: '/conversations',
  adminOverview: '/admin/overview',
  adminConversations: '/admin/conversations',
  /** Fase 3 — serviços de IA (services/). */
  generationAvatar: '/generation/avatar',
  generationStatus: '/generation/status',
  animationLipSync: '/animation/lip-sync',
  animationStatus: '/animation/status',
  visionOcr: '/vision/ocr',
} as const;

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export interface HealthResponse {
  status: 'ok';
  timestamp: string;
}

export interface ListAvatarsResponse {
  avatars: import('../../../shared/types').AvatarConfig[];
}

/** Corpo aceito por POST /avatars e PUT /avatars/:id (normalizado no servidor). */
export type AvatarWriteRequest = Partial<import('../../../shared/types').AvatarConfig>;

export interface ListConversationsResponse {
  conversations: Array<import('../../../shared/types').ConversationRecord & { messageCount: number }>;
}

export interface ClearConversationsResponse {
  removed: number;
}

// ── Contratos dos serviços de IA (Fase 3) ────────────────────────────────────
// Rotas reais: POST /generation/avatar, GET /generation/status/:jobId,
// POST /animation/lip-sync, GET /animation/status/:jobId, POST /vision/ocr.

export type AiJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface CreateGenerationRequest {
  prompt: string;
  /** Imagem de referência: URL http(s) ou data URI base64 (≤10MB). */
  reference?: string;
  negativePrompt?: string;
  guidanceScale?: number;
  numInferenceSteps?: number;
  width?: number;
  height?: number;
  /** Se true, ao concluir o job um avatar é criado no servidor com a imagem gerada. */
  saveAsAvatar?: boolean;
  avatarName?: string;
}

export interface GenerationJobResponse {
  jobId: string;
  status: AiJobStatus;
}

export interface GenerationStatusResponse {
  jobId: string;
  status: AiJobStatus;
  imageUrl?: string;
  error?: string;
}

export interface CreateAnimationRequest {
  /** Áudio base64 (data URI ou cru, ≤10MB decodificado). */
  audioBase64: string;
  /** Imagem base do avatar: URL ou data URI. */
  imageUrl: string;
}

export interface AnimationJobResponse {
  jobId: string;
  status: AiJobStatus;
}

export interface AnimationStatusResponse {
  jobId: string;
  status: AiJobStatus;
  videoUrl?: string;
  error?: string;
}

export interface OcrRequest {
  /** Imagem base64 (data URI ou cru, ≤10MB decodificado). */
  imageBase64: string;
  language?: string;
}

export interface OcrResult {
  text: string;
  confidence: number;
  /** [x, y, w, h] — origem e tamanho da caixa detectada. */
  bbox: [number, number, number, number];
}

export interface OcrResponse {
  texts: OcrResult[];
}

// ── Contratos dos agentes/orquestrador (Fase 4) ─────────────────────────────

export interface OrchestrateRequest {
  /** Comando em linguagem natural (ex.: "Crie uma concierge de farmácia de 30 anos e faça-a dizer 'Bem-vindo'"). */
  command: string;
  /** Sessão de memória curta (mantém o último avatar entre turnos). */
  sessionId?: string;
}

export interface OrchestrateResult {
  avatarId?: string;
  imageUrl?: string;
  videoUrl?: string;
  speech?: string;
  steps: string[];
  sessionId: string;
}

/** Evento SSE de POST /api/agents/orchestrate. */
export type OrchestrateEvent =
  | { type: 'reasoning'; message: string }
  | { type: 'step'; tool: string; status: 'started' | 'completed' | 'failed'; message: string }
  | { type: 'result'; data: OrchestrateResult }
  | { type: 'error'; message: string };

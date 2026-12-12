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

// ── Contratos da Fase 3 (serviços de IA) — tipos apenas, sem implementação ────

export interface GenerateAvatarRequest {
  prompt: string;
  /** URL/caminho de imagem de referência opcional (retrato). */
  referenceImage?: string;
  width?: number;
  height?: number;
}

export interface GenerateAvatarResponse {
  /** Id do trabalho; Fase 3 define fila/polling ou retorno síncrono. */
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  imageUrl?: string;
}

export interface AnimateAvatarRequest {
  avatarId: string;
  /** Áudio (URL, data URI ou caminho do serviço de animação). */
  audioUrl: string;
  renderer?: 'remote';
}

export interface AnimateAvatarResponse {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  videoUrl?: string;
}

export interface OcrRequest {
  imageUrl: string;
  language?: string;
}

export interface OcrResponse {
  text: string;
  blocks: Array<{ text: string; confidence: number; bbox: [number, number, number, number] }>;
}

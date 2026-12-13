import type {
  AnimationJobResponse,
  AnimationStatusResponse,
  AvatarConfig,
  ChatRequest,
  ChatResponse,
  ConversationRecord,
  CreateAnimationRequest,
  CreateGenerationRequest,
  GenerationJobResponse,
  GenerationStatusResponse,
  LanguageInfo,
  OcrRequest,
  OcrResponse,
  OrchestrateEvent,
  OrchestrateRequest,
  PipelineOverview,
  ProviderStatus,
  RendererOverview,
  RuntimeInfo,
} from '@contracts/index';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new ApiError('Não foi possível falar com o servidor da plataforma.', 0, 'network_error');
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const errorBody = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      errorBody?.message ?? `Falha na requisição (HTTP ${response.status}).`,
      response.status,
      errorBody?.code ?? 'request_failed',
    );
  }

  return payload as T;
}

export const api = {
  runtime: () => request<RuntimeInfo>('/runtime'),
  provider: () => request<ProviderStatus>('/provider'),
  languages: () => request<{ languages: LanguageInfo[]; default: string }>('/languages'),
  renderers: () => request<RendererOverview>('/renderers'),
  pipeline: () => request<PipelineOverview>('/pipeline'),

  avatars: {
    list: () => request<{ avatars: AvatarConfig[] }>('/avatars').then((data) => data.avatars),
    create: (avatar: Partial<AvatarConfig>) =>
      request<AvatarConfig>('/avatars', { method: 'POST', body: JSON.stringify(avatar) }),
    update: (avatar: AvatarConfig) =>
      request<AvatarConfig>(`/avatars/${avatar.id}`, { method: 'PUT', body: JSON.stringify(avatar) }),
    remove: (id: string) => request<void>(`/avatars/${id}`, { method: 'DELETE' }),
  },

  chat: (payload: ChatRequest) =>
    request<ChatResponse>('/chat', { method: 'POST', body: JSON.stringify(payload) }),

  /** Fase 3 — serviços de IA (services/). */
  ai: {
    generateAvatar: (payload: CreateGenerationRequest) =>
      request<GenerationJobResponse>('/generation/avatar', { method: 'POST', body: JSON.stringify(payload) }),
    generationStatus: (jobId: string) =>
      request<GenerationStatusResponse>(`/generation/status/${jobId}`),
    animateLipSync: (payload: CreateAnimationRequest) =>
      request<AnimationJobResponse>('/animation/lip-sync', { method: 'POST', body: JSON.stringify(payload) }),
    animationStatus: (jobId: string) =>
      request<AnimationStatusResponse>(`/animation/status/${jobId}`),
    ocr: (payload: OcrRequest) =>
      request<OcrResponse>('/vision/ocr', { method: 'POST', body: JSON.stringify(payload) }),
  },

  /** Fase 4 — orquestrador de agentes via SSE (POST /agents/orchestrate). */
  agents: {
    orchestrate: async (
      payload: OrchestrateRequest,
      onEvent: (event: OrchestrateEvent) => void,
      signal?: AbortSignal,
    ): Promise<void> => {
      let response: Response;
      try {
        response = await fetch('/api/agents/orchestrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        });
      } catch {
        throw new ApiError('Não foi possível falar com o orquestrador de agentes.', 0, 'network_error');
      }
      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '');
        const payloadBody = text ? (JSON.parse(text) as { error?: { code?: string; message?: string } }) : null;
        throw new ApiError(
          payloadBody?.error?.message ?? `Falha ao iniciar a orquestração (HTTP ${response.status}).`,
          response.status,
          payloadBody?.error?.code ?? 'request_failed',
        );
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';
        for (const chunk of chunks) {
          const line = chunk.split('\n').find((entry) => entry.startsWith('data: '));
          if (line) onEvent(JSON.parse(line.slice(6)) as OrchestrateEvent);
        }
      }
    },
  },

  conversations: {
    list: () =>
      request<{ conversations: Array<ConversationRecord & { messageCount: number }> }>('/conversations').then(
        (data) => data.conversations,
      ),
    get: (id: string) => request<ConversationRecord>(`/conversations/${id}`),
    remove: (id: string) => request<void>(`/conversations/${id}`, { method: 'DELETE' }),
  },

  admin: {
    overview: (token: string) =>
      request<Record<string, unknown>>('/admin/overview', { headers: { 'x-admin-token': token } }),
    clearConversations: (token: string) =>
      request<{ removed: number }>('/admin/conversations', {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      }),
  },
};

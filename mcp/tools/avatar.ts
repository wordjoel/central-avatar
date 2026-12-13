import {
  apiJson,
  createInternalApiClient,
  InternalApiError,
  type InternalApiClient,
} from './client';

export interface SaveGeneratedAvatarInput {
  image_url: string;
  name: string;
  metadata?: {
    role?: string;
    description?: string;
    instructions?: string;
    traits?: string[];
    [key: string]: unknown;
  };
}

export interface SaveGeneratedAvatarResult {
  avatar_id: string;
  name: string;
}

interface AvatarRecord {
  id: string;
  name: string;
}

/**
 * Salva um avatar gerado na biblioteca persistente do Estúdio via CRUD real
 * da API (Fase 2). A imagem vai para `appearance.generatedImageUrl`; papel e
 * instruções vêm de `metadata` quando fornecidos.
 */
export async function saveGeneratedAvatar(
  input: SaveGeneratedAvatarInput,
  client: InternalApiClient = createInternalApiClient(),
): Promise<SaveGeneratedAvatarResult> {
  if (!input.image_url?.trim()) {
    throw new Error('image_url vazia: gere o avatar antes de salvar.');
  }
  const metadata = input.metadata ?? {};
  const traits = Array.isArray(metadata.traits)
    ? metadata.traits.filter((trait) => typeof trait === 'string').slice(0, 12)
    : [];
  const created = await apiJson<AvatarRecord>(client, 'POST', '/avatars', {
    name: input.name.slice(0, 48),
    appearance: { generatedImageUrl: input.image_url },
    personality: {
      role:
        typeof metadata.role === 'string' && metadata.role.trim()
          ? metadata.role.slice(0, 120)
          : 'Avatar gerado via MCP (Fase 4)',
      instructions: String(metadata.instructions ?? metadata.description ?? '').slice(0, 2000),
      traits,
    },
  });
  return { avatar_id: created.id, name: created.name };
}

export interface GetAvatarStatusInput {
  job_id: string;
}

export interface GetAvatarStatusResult {
  job_id: string;
  kind: 'generation' | 'animation';
  status: string;
  image_url?: string;
  video_url?: string;
  error?: string;
}

interface GenerationStatusBody {
  jobId: string;
  status: string;
  imageUrl?: string;
  error?: string;
}

interface AnimationStatusBody {
  jobId: string;
  status: string;
  videoUrl?: string;
  error?: string;
}

/**
 * Consulta o status de um job assíncrono (geração ou animação). Tenta a
 * fila de geração primeiro; se o job não existir lá, consulta a de animação.
 */
export async function getAvatarStatus(
  input: GetAvatarStatusInput,
  client: InternalApiClient = createInternalApiClient(),
): Promise<GetAvatarStatusResult> {
  try {
    const body = await apiJson<GenerationStatusBody>(client, 'GET', `/generation/status/${input.job_id}`);
    return {
      job_id: body.jobId,
      kind: 'generation',
      status: body.status,
      image_url: body.imageUrl,
      error: body.error,
    };
  } catch (error) {
    if (!(error instanceof InternalApiError) || error.status !== 404) throw error;
  }
  const body = await apiJson<AnimationStatusBody>(client, 'GET', `/animation/status/${input.job_id}`);
  return {
    job_id: body.jobId,
    kind: 'animation',
    status: body.status,
    video_url: body.videoUrl,
    error: body.error,
  };
}

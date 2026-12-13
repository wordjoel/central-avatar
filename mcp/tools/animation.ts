import {
  apiJson,
  createInternalApiClient,
  pollUntilCompleted,
  type InternalApiClient,
  type PollOptions,
} from './client';

export interface AnimateAvatarInput {
  avatar_id: string;
  audio_base64: string;
  emotion?: 'neutral' | 'happy';
}

export interface AnimateAvatarResult {
  job_id: string;
  video_url: string;
  avatar_id: string;
  emotion: string;
}

interface JobCreated {
  jobId: string;
  status: string;
}

interface AnimationStatus {
  jobId: string;
  status: string;
  videoUrl?: string;
  error?: string;
}

interface AvatarRecord {
  id: string;
  appearance?: {
    src?: string;
    generatedImageUrl?: string | null;
  };
}

/**
 * Aplica sincronização labial a um avatar existente usando um áudio.
 * Resolve a imagem base (`generatedImageUrl` ou `src` do preset), enfileira
 * o job no serviço de animação (Fase 3) e aguarda o vídeo.
 */
export async function animateAvatarLipsync(
  input: AnimateAvatarInput,
  client: InternalApiClient = createInternalApiClient(),
  options: PollOptions = {},
): Promise<AnimateAvatarResult> {
  const avatar = await apiJson<AvatarRecord>(client, 'GET', `/avatars/${input.avatar_id}`);
  let imageUrl = avatar.appearance?.generatedImageUrl || avatar.appearance?.src || '';
  if (imageUrl.startsWith('/')) {
    imageUrl = new URL(client.baseUrl).origin + imageUrl;
  }
  if (!imageUrl) {
    throw new Error(
      `O avatar ${input.avatar_id} não tem imagem base (generatedImageUrl/src). Gere ou escolha um retrato antes de animar.`,
    );
  }
  if (!input.audio_base64?.trim()) {
    throw new Error('audio_base64 vazio: envie o áudio (data URI ou base64 cru) para o lip sync.');
  }
  const job = await apiJson<JobCreated>(client, 'POST', '/animation/lip-sync', {
    audioBase64: input.audio_base64,
    imageUrl,
  });
  const done = await pollUntilCompleted(
    () => apiJson<AnimationStatus>(client, 'GET', `/animation/status/${job.jobId}`),
    'a animação de lip sync',
    options,
  );
  if (!done.videoUrl) {
    throw new Error('A animação concluiu sem vídeo — resposta inesperada do serviço de animação.');
  }
  return {
    job_id: job.jobId,
    video_url: done.videoUrl,
    avatar_id: input.avatar_id,
    emotion: input.emotion ?? 'neutral',
  };
}

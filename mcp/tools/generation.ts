import {
  apiJson,
  createInternalApiClient,
  pollUntilCompleted,
  type InternalApiClient,
  type PollOptions,
} from './client';

export interface GenerateAvatarInput {
  prompt: string;
  reference_image?: string;
  style?: 'realistic' | 'cinematic';
}

export interface GenerateAvatarResult {
  job_id: string;
  image_url: string;
  prompt: string;
}

interface JobCreated {
  jobId: string;
  status: string;
}

interface GenerationStatus {
  jobId: string;
  status: string;
  imageUrl?: string;
  error?: string;
}

/**
 * Gera um novo avatar ultra-realista a partir de uma descrição textual.
 * Enfileira o job no serviço de geração (Fase 3), aguarda a conclusão por
 * polling e devolve a URL da imagem. Sem provedor real configurado o job
 * falha explicitamente no servidor — nada é simulado.
 */
export async function generateAvatar(
  input: GenerateAvatarInput,
  client: InternalApiClient = createInternalApiClient(),
  options: PollOptions = {},
): Promise<GenerateAvatarResult> {
  const styleSuffix =
    input.style === 'cinematic' ? ', cinematic lighting, shallow depth of field, film still' : '';
  const prompt = input.prompt.trim() + styleSuffix;
  const job = await apiJson<JobCreated>(client, 'POST', '/generation/avatar', {
    prompt,
    reference: input.reference_image,
    width: input.style === 'cinematic' ? 1344 : 1024,
    height: input.style === 'cinematic' ? 768 : 1024,
  });
  const done = await pollUntilCompleted(
    () => apiJson<GenerationStatus>(client, 'GET', `/generation/status/${job.jobId}`),
    'a geração do avatar',
    options,
  );
  if (!done.imageUrl) {
    throw new Error('A geração concluiu sem imagem — resposta inesperada do serviço de geração.');
  }
  return { job_id: job.jobId, image_url: done.imageUrl, prompt };
}

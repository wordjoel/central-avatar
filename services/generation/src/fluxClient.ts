import { createHash } from 'node:crypto';

export interface GenerationInput {
  prompt: string;
  negativePrompt?: string;
  /** Referência: URL http(s) ou data URI base64. */
  reference?: string;
  guidanceScale?: number;
  numInferenceSteps?: number;
  width?: number;
  height?: number;
}

export interface GenerationResult {
  imageUrl: string;
}

export interface GenerationProvider {
  readonly id: string;
  generate(input: GenerationInput): Promise<GenerationResult>;
}

export const GENERATION_TIMEOUT_MS = 60_000;

/** PNG 1×1 transparente — placeholder determinístico do provedor mock. */
const MOCK_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Provedor mock para desenvolvimento/testes: retorna sempre a mesma imagem
 * placeholder e declara `id: 'mock'` — nunca se apresenta como geração real.
 */
export class MockGenerationProvider implements GenerationProvider {
  readonly id = 'mock';

  async generate(_input: GenerationInput): Promise<GenerationResult> {
    return { imageUrl: MOCK_PNG_DATA_URI };
  }
}

/**
 * FLUX via Hugging Face Inference API (black-forest-labs/FLUX.1-schnell).
 * Exige HF_TOKEN/HUGGINGFACE_TOKEN no servidor. Atenção à licença dos pesos
 * FLUX.1-schnell (FLUX.1-dev é não-comercial; confirmar termos antes de uso
 * comercial) — ver docs/AUDITORIA_TECNICA.md §5.
 */
export class HuggingFaceGenerationProvider implements GenerationProvider {
  readonly id = 'huggingface';

  constructor(
    private readonly token: string,
    private readonly endpoint = 'https://api-inference.huggingface.co/models/black-forest-labs/FLUX.1-schnell',
  ) {}

  async generate(input: GenerationInput): Promise<GenerationResult> {
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        Accept: 'image/png',
      },
      body: JSON.stringify({
        inputs: input.prompt,
        parameters: {
          negative_prompt: input.negativePrompt ?? '',
          guidance_scale: input.guidanceScale ?? 3.5,
          num_inference_steps: input.numInferenceSteps ?? 4,
          width: input.width ?? 1024,
          height: input.height ?? 1024,
        },
      }),
      signal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Hugging Face Inference falhou (HTTP ${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return { imageUrl: `data:image/png;base64,${bytes.toString('base64')}` };
  }
}

/**
 * Serviço HTTP externo de geração (endpoint próprio com GPU, ex.: container
 * com FLUX local). Contrato: POST {prompt, negativePrompt, reference,
 * guidanceScale, numInferenceSteps, width, height} → {imageUrl|image_url}.
 */
export class HttpGenerationProvider implements GenerationProvider {
  readonly id = 'http';

  constructor(private readonly url: string) {}

  async generate(input: GenerationInput): Promise<GenerationResult> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Serviço de geração falhou (HTTP ${response.status}).`);
    const payload = (await response.json()) as { imageUrl?: string; image_url?: string };
    const imageUrl = payload.imageUrl ?? payload.image_url;
    if (!imageUrl) throw new Error('Serviço de geração não retornou imageUrl.');
    return { imageUrl };
  }
}

export class DisabledGenerationProvider implements GenerationProvider {
  readonly id = 'disabled';

  constructor(private readonly reason: string) {}

  async generate(_input: GenerationInput): Promise<GenerationResult> {
    throw new Error(this.reason);
  }
}

export interface GenerationEnv {
  GENERATION_PROVIDER?: string;
  HF_TOKEN?: string;
  HUGGINGFACE_TOKEN?: string;
  GENERATION_SERVICE_URL?: string;
}

/** Seleciona o provedor por ambiente; sem configuração, fica honestamente desligado. */
export function createGenerationProvider(env: GenerationEnv): GenerationProvider {
  const mode = (env.GENERATION_PROVIDER ?? '').trim().toLowerCase();
  if (mode === 'mock') return new MockGenerationProvider();
  if (mode === 'huggingface') {
    const token = env.HF_TOKEN ?? env.HUGGINGFACE_TOKEN ?? '';
    if (!token) {
      return new DisabledGenerationProvider('GENERATION_PROVIDER=huggingface, mas HF_TOKEN/HUGGINGFACE_TOKEN não está definido no servidor.');
    }
    return new HuggingFaceGenerationProvider(token);
  }
  if (mode === 'http' || mode === 'sidecar') {
    if (!env.GENERATION_SERVICE_URL) {
      return new DisabledGenerationProvider(
        `GENERATION_PROVIDER=${mode}, mas GENERATION_SERVICE_URL não está definido no servidor (ex.: http://flux:8188/generate).`,
      );
    }
    return new HttpGenerationProvider(env.GENERATION_SERVICE_URL);
  }
  return new DisabledGenerationProvider(
    'Provedor de geração não configurado: defina GENERATION_PROVIDER=mock|huggingface|http|sidecar no servidor.',
  );
}

/**
 * Serviço de geração com cache em memória por prompt+parâmetros:
 * mesma entrada → mesma imagem, sem rechamar o provedor.
 * (Upscaling/Real-ESRGAN entra como pós-processo do provedor HTTP/GPU na
 * Fase 3.x; o mock declara explicitamente que não faz upscale.)
 */
export class GenerationService {
  private readonly cache = new Map<string, string>();

  constructor(readonly provider: GenerationProvider) {}

  private cacheKey(input: GenerationInput): string {
    return createHash('sha256')
      .update(JSON.stringify([input.prompt, input.negativePrompt ?? '', input.reference ?? '', input.guidanceScale ?? '', input.numInferenceSteps ?? '', input.width ?? '', input.height ?? '']))
      .digest('hex');
  }

  async generate(input: GenerationInput): Promise<GenerationResult> {
    const key = this.cacheKey(input);
    const cached = this.cache.get(key);
    if (cached) return { imageUrl: cached };
    const result = await this.provider.generate(input);
    this.cache.set(key, result.imageUrl);
    return result;
  }

  get cacheSize(): number {
    return this.cache.size;
  }
}

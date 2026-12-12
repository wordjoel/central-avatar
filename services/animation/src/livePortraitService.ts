import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AnimationInput {
  /** Áudio base64 (data URI ou cru). */
  audioBase64: string;
  /** Imagem base do avatar (URL ou data URI). */
  imageUrl: string;
}

export interface AnimationResult {
  videoUrl: string;
}

export interface AnimationProvider {
  readonly id: string;
  animate(input: AnimationInput): Promise<AnimationResult>;
}

export const ANIMATION_TIMEOUT_MS = 120_000;

function mockVideoDataUri(): string {
  const assetPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'mock.webm');
  return `data:video/webm;base64,${readFileSync(assetPath).toString('base64')}`;
}

/**
 * Provedor mock p/ dev/testes: devolve um WebM curto de exemplo
 * (services/animation/assets/mock.webm, gerado localmente) e declara
 * `id: 'mock'` — não é saída do FasterLivePortrait.
 */
export class MockAnimationProvider implements AnimationProvider {
  readonly id = 'mock';

  async animate(_input: AnimationInput): Promise<AnimationResult> {
    return { videoUrl: mockVideoDataUri() };
  }
}

/**
 * Serviço HTTP externo de animação (GPU própria): FasterLivePortrait/MuseTalk.
 * Contrato: POST {audioBase64, imageUrl} (também aceita snake_case) →
 * {videoUrl|video_url}. Ver docs/RENDERER-ADAPTERS.md e os perfis de licença
 * em shared/render-profiles.ts (MuseTalk/FasterLivePortrait: auditar a cadeia
 * de licenças dos pesos/detectores antes de uso comercial).
 */
export class HttpAnimationProvider implements AnimationProvider {
  readonly id = 'http';

  constructor(private readonly url: string) {}

  async animate(input: AnimationInput): Promise<AnimationResult> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audio_base64: input.audioBase64,
        image_url: input.imageUrl,
        audioBase64: input.audioBase64,
        imageUrl: input.imageUrl,
      }),
      signal: AbortSignal.timeout(ANIMATION_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Serviço de animação falhou (HTTP ${response.status}).`);
    const payload = (await response.json()) as { videoUrl?: string; video_url?: string };
    const videoUrl = payload.videoUrl ?? payload.video_url;
    if (!videoUrl) throw new Error('Serviço de animação não retornou videoUrl.');
    return { videoUrl };
  }
}

export class DisabledAnimationProvider implements AnimationProvider {
  readonly id = 'disabled';

  constructor(private readonly reason: string) {}

  async animate(_input: AnimationInput): Promise<AnimationResult> {
    throw new Error(this.reason);
  }
}

export interface AnimationEnv {
  ANIMATION_PROVIDER?: string;
  ANIMATION_SERVICE_URL?: string;
}

export function createAnimationProvider(env: AnimationEnv): AnimationProvider {
  const mode = (env.ANIMATION_PROVIDER ?? '').trim().toLowerCase();
  if (mode === 'mock') return new MockAnimationProvider();
  if (mode === 'http') {
    if (!env.ANIMATION_SERVICE_URL) {
      return new DisabledAnimationProvider('ANIMATION_PROVIDER=http, mas ANIMATION_SERVICE_URL não está definido no servidor.');
    }
    return new HttpAnimationProvider(env.ANIMATION_SERVICE_URL);
  }
  return new DisabledAnimationProvider(
    'Provedor de animação não configurado: defina ANIMATION_PROVIDER=mock|http no servidor (FasterLivePortrait exige serviço com GPU).',
  );
}

import { createAnimationProvider, type AnimationProvider } from '../../animation/src/livePortraitService';
import { createGenerationProvider, GenerationService, type GenerationProvider } from '../../generation/src/fluxClient';
import type { JobProcessor } from './queue';

export interface AiProviders {
  generation: GenerationProvider;
  animation: AnimationProvider;
}

/** Monta provedores a partir das variáveis de ambiente (module único api/worker). */
export function providersFromEnv(env: NodeJS.ProcessEnv): AiProviders {
  return {
    generation: createGenerationProvider(env),
    animation: createAnimationProvider(env),
  };
}

/**
 * Processador de jobs compartilhado entre a API (modo inline) e o worker Redis.
 * Geração passa pelo cache de prompt; animação delega ao provedor configurado.
 */
export function createAiProcessor(providers: AiProviders): JobProcessor {
  const generation = new GenerationService(providers.generation);
  return async (kind, payload) => {
    if (kind === 'generation') {
      const result = await generation.generate({
        prompt: String(payload.prompt ?? ''),
        negativePrompt: typeof payload.negativePrompt === 'string' ? payload.negativePrompt : undefined,
        reference: typeof payload.reference === 'string' ? payload.reference : undefined,
        guidanceScale: typeof payload.guidanceScale === 'number' ? payload.guidanceScale : undefined,
        numInferenceSteps: typeof payload.numInferenceSteps === 'number' ? payload.numInferenceSteps : undefined,
        width: typeof payload.width === 'number' ? payload.width : undefined,
        height: typeof payload.height === 'number' ? payload.height : undefined,
      });
      return { resultUrl: result.imageUrl };
    }
    const result = await providers.animation.animate({
      audioBase64: String(payload.audioBase64 ?? ''),
      imageUrl: String(payload.imageUrl ?? ''),
    });
    return { resultUrl: result.videoUrl };
  };
}

import { createClient } from 'redis';
import { createAnimationProvider } from '../../services/animation/src/livePortraitService';
import { createGenerationProvider, GenerationService } from '../../services/generation/src/fluxClient';
import { InMemoryJobStore, RedisJobStore, type JobStore, type RedisLike } from '../../services/queue/src/jobStore';
import { JobQueueService } from '../../services/queue/src/queue';
import { createOcrProvider, type OcrProvider } from '../../services/vision/src/ocrService';
import { config } from './config';
import { createDefaultAvatar } from './avatar-schema';
import { upsertAvatar } from './store';

export interface AiServices {
  queue: JobQueueService;
  ocr: OcrProvider;
  generationProviderId: string;
  animationProviderId: string;
}

/**
 * Monta a camada de serviços de IA (Fase 3) a partir do ambiente.
 *
 * - REDIS_URL definida → jobs no Redis (processados pelo serviço `worker`);
 *   a conexão é assíncrona e o cliente enfileira comandos até conectar.
 * - Sem REDIS_URL → fila inline em memória no mesmo processo (dev/Vercel).
 * - Provedores mock/huggingface/http conforme GENERATION_PROVIDER,
 *   ANIMATION_PROVIDER e OCR_PROVIDER (ver módulos em services/).
 */
export function buildAiServices(): AiServices {
  const generationProvider = createGenerationProvider(process.env);
  const animationProvider = createAnimationProvider(process.env);
  const ocr = createOcrProvider(process.env);
  const generationService = new GenerationService(generationProvider);

  let store: JobStore = new InMemoryJobStore();
  let redisClient: RedisLike | null = null;
  let connectedRedis: RedisLike | null = null;

  if (config.ai.redisUrl) {
    redisClient = createClient({ url: config.ai.redisUrl }) as unknown as RedisLike;
    redisClient.on('error', (error) => console.error('[ai] erro redis:', error.message));
    store = new RedisJobStore(redisClient);
    void redisClient
      .connect()
      .then(() => {
        connectedRedis = redisClient;
        console.log('[ai] fila Redis conectada; jobs serão processados pelo worker');
      })
      .catch((error: unknown) => {
        console.error('[ai] falha ao conectar no Redis; jobs ficarão enfileirados:', error);
      });
  }

  const queue = new JobQueueService(store, () => connectedRedis, async (kind, payload) => {
    if (kind === 'generation') {
      const result = await generationService.generate({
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
    const animated = await animationProvider.animate({
      audioBase64: String(payload.audioBase64 ?? ''),
      imageUrl: String(payload.imageUrl ?? ''),
    });
    return { resultUrl: animated.videoUrl };
  });

  queue.onGenerationCompleted = async (job, imageUrl) => {
    if (job.payload.saveAsAvatar !== true) return;
    const prompt = String(job.payload.prompt ?? 'Avatar gerado').slice(0, 60);
    const name =
      typeof job.payload.avatarName === 'string' && job.payload.avatarName.trim()
        ? job.payload.avatarName.slice(0, 60)
        : prompt;
    const avatar = createDefaultAvatar({ name });
    avatar.appearance.generatedImageUrl = imageUrl;
    avatar.personality.role = 'Avatar gerado por IA (Fase 3)';
    await upsertAvatar(avatar);
  };

  return {
    queue,
    ocr,
    generationProviderId: generationProvider.id,
    animationProviderId: animationProvider.id,
  };
}

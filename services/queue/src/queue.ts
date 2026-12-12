import { queuedRecord, type AiJobKind, type JobRecord, type JobStore, type RedisLike } from './jobStore';

export const QUEUE_NAMES: Record<AiJobKind, string> = {
  generation: 'generation:jobs',
  animation: 'animation:jobs',
};

/** Processa um job e devolve a URL do resultado (imagem/vídeo). */
export type JobProcessor = (kind: AiJobKind, payload: Record<string, unknown>) => Promise<{ resultUrl: string }>;

/** Hook opcional chamado após um job de geração concluir (ex.: salvar avatar). */
export type GenerationCompletedHook = (job: JobRecord, imageUrl: string) => Promise<void> | void;

/**
 * Fila de jobs de IA.
 *
 * - Com Redis: publica em listas (`generation:jobs`/`animation:jobs`) e o
 *   processo worker (services/queue/src/worker.ts) consome com BRPOP.
 * - Sem Redis: processa em background no mesmo processo (setImmediate),
 *   mantendo a API não-bloqueante — dev/testes.
 *
 * Nos dois modos o estado vive no JobStore (`job:<id>` no Redis ou memória).
 */
export class JobQueueService {
  onGenerationCompleted: GenerationCompletedHook | null = null;

  constructor(
    private readonly store: JobStore,
    private readonly redis: RedisLike | null | (() => RedisLike | null),
    private readonly processor: JobProcessor,
  ) {}

  private redisClient(): RedisLike | null {
    return typeof this.redis === 'function' ? this.redis() : this.redis;
  }

  get jobStore(): JobStore {
    return this.store;
  }

  async submit(kind: AiJobKind, payload: Record<string, unknown>): Promise<JobRecord> {
    const record = queuedRecord(kind, payload);
    await this.store.create(record);
    const redis = this.redisClient();
    if (redis) {
      await redis.lPush(QUEUE_NAMES[kind], JSON.stringify({ jobId: record.id, payload }));
    } else {
      setImmediate(() => {
        void this.process(record.id, kind, payload);
      });
    }
    return record;
  }

  async getJob(id: string): Promise<JobRecord | null> {
    return this.store.get(id);
  }

  /** Executa um job já enfileirado (usado pelo modo inline e pelo worker). */
  async process(jobId: string, kind: AiJobKind, payload: Record<string, unknown>): Promise<void> {
    await this.store.update(jobId, { status: 'processing' });
    try {
      const { resultUrl } = await this.processor(kind, payload);
      await this.store.update(jobId, { status: 'completed', resultUrl });
      if (kind === 'generation' && this.onGenerationCompleted) {
        const done = await this.store.get(jobId);
        if (done) await this.onGenerationCompleted(done, resultUrl);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro inesperado no worker de IA.';
      await this.store.update(jobId, { status: 'failed', error: message });
    }
  }
}

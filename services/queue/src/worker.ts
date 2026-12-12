/**
 * Worker de IA (Fase 3): consome `generation:jobs` e `animation:jobs` do Redis
 * e executa os provedores configurados. Rodar via:
 *   REDIS_URL=redis://localhost:6379 npx tsx services/queue/src/worker.ts
 * (no compose, o serviço `worker` usa a mesma imagem da API.)
 */
import { createClient } from 'redis';
import { InMemoryJobStore, RedisJobStore, type RedisLike } from './jobStore';
import { createAiProcessor, providersFromEnv } from './processor';
import { JobQueueService, QUEUE_NAMES } from './queue';
import { createDefaultAvatar } from '../../../server/src/avatar-schema';
import { upsertAvatar } from '../../../server/src/store';
import type { AiJobKind } from './jobStore';

async function main(): Promise<void> {
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const providers = providersFromEnv(process.env);
  const processor = createAiProcessor(providers);

  const client = createClient({ url: redisUrl }) as unknown as RedisLike;
  client.on('error', (error) => console.error('[worker] erro redis:', error.message));
  await client.connect();

  // blocking client dedicado ao BRPOP; o store usa a conexão principal.
  const blocking = client.duplicate();
  await blocking.connect();

  const store = new RedisJobStore(client);
  const queue = new JobQueueService(store, client, processor);

  // Mesmo hook da API (server/src/ai-services.ts): com Redis quem executa o
  // job é este processo, então é aqui que o avatar precisa ser salvo.
  // Requer DATA_DIR compartilhado com a API (volume api-data no compose).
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
    console.log(`[worker] avatar "${name}" salvo a partir do job ${job.id}`);
  };
  console.log(
    `[worker] ouvindo ${QUEUE_NAMES.generation} + ${QUEUE_NAMES.animation} ` +
      `(generation=${providers.generation.id} animation=${providers.animation.id} redis=${redisUrl})`,
  );

  const kinds: AiJobKind[] = ['generation', 'animation'];
  for (;;) {
    // BRPOP com timeout em duas filas: alterna para não prender uma fila só.
    let handled = false;
    for (const kind of kinds) {
      const popped = await blocking.brPop(QUEUE_NAMES[kind], 2);
      if (!popped) continue;
      handled = true;
      try {
        const { jobId, payload } = JSON.parse(popped.element) as {
          jobId: string;
          payload: Record<string, unknown>;
        };
        console.log(`[worker] job ${jobId} (${kind})`);
        await queue.process(jobId, kind, payload);
        const done = await store.get(jobId);
        console.log(`[worker] job ${jobId} -> ${done?.status ?? 'desconhecido'}`);
      } catch (error) {
        console.error('[worker] erro ao processar mensagem:', error instanceof Error ? error.message : error);
      }
    }
    void handled;
  }
}

main().catch((error) => {
  console.error('[worker] falha fatal:', error);
  process.exit(1);
});

// Referência para tree-shaking/imports circulares futuros: store em memória
// permanece disponível para testes que importam este módulo.
export { InMemoryJobStore };

/**
 * Fase 3 — serviços de IA com provedores mock (sem rede/GPU):
 * geração assíncrona + cache, animação, OCR, validações e estado honesto
 * quando o provedor não está configurado (503, nunca sucesso simulado).
 */
import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';
import { MockAnimationProvider } from '../services/animation/src/livePortraitService';
import { GenerationService, MockGenerationProvider, type GenerationProvider } from '../services/generation/src/fluxClient';
import { InMemoryJobStore } from '../services/queue/src/jobStore';
import { JobQueueService } from '../services/queue/src/queue';
import { createAiProcessor } from '../services/queue/src/processor';
import { DisabledOcrProvider, type OcrProvider } from '../services/vision/src/ocrService';
import { createAiRouter } from '../server/src/ai-routes';

interface Servers {
  close: () => Promise<void>;
  base: string;
}

async function startApp(ocr: OcrProvider, onGenerationCompleted?: () => void): Promise<Servers> {
  const queue = new JobQueueService(
    new InMemoryJobStore(),
    null,
    createAiProcessor({ generation: new MockGenerationProvider(), animation: new MockAnimationProvider() }),
  );
  if (onGenerationCompleted) {
    queue.onGenerationCompleted = () => onGenerationCompleted();
  }
  const app = express();
  app.use('/api', createAiRouter({ queue, ocr }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function postJson<T>(base: string, route: string, body: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(`${base}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

async function pollStatus<T extends { status: string }>(base: string, route: string): Promise<T> {
  for (let i = 0; i < 50; i += 1) {
    const response = await fetch(`${base}${route}`);
    const data = (await response.json()) as T;
    if (data.status === 'completed' || data.status === 'failed') return data;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('job não concluiu no prazo do teste');
}

describe('GenerationService (cache de prompt)', () => {
  it('reaproveita a imagem para o mesmo prompt sem rechamar o provedor', async () => {
    let calls = 0;
    const counting: GenerationProvider = {
      id: 'fake',
      async generate() {
        calls += 1;
        return { imageUrl: `data:image/png;base64,fake-${calls}` };
      },
    };
    const service = new GenerationService(counting);
    const first = await service.generate({ prompt: 'Concierge de farmácia, pele realista, poros visíveis' });
    const second = await service.generate({ prompt: 'Concierge de farmácia, pele realista, poros visíveis' });
    expect(second.imageUrl).toBe(first.imageUrl);
    expect(calls).toBe(1);
    expect(service.cacheSize).toBe(1);
  });
});

describe('rotas de IA (provedores mock)', () => {
  let savedAvatars = 0;
  const servers: Servers[] = [];

  afterAll(async () => {
    for (const server of servers) await server.close();
  });

  it('gera avatar: POST retorna jobId e o status completa com imagem', async () => {
    const server = await startApp(new DisabledOcrProvider('ocr off'), () => {
      savedAvatars += 1;
    });
    servers.push(server);

    const created = await postJson<{ jobId: string; status: string }>(server.base, '/api/generation/avatar', {
      prompt: 'Concierge de farmácia, pele realista, poros visíveis',
      saveAsAvatar: true,
    });
    expect(created.status).toBe(202);
    expect(created.body.jobId).toBeTruthy();

    const done = await pollStatus<{ status: string; imageUrl?: string }>(
      server.base,
      `/api/generation/status/${created.body.jobId}`,
    );
    expect(done.status).toBe('completed');
    expect(done.imageUrl?.startsWith('data:image/png')).toBe(true);
    expect(savedAvatars).toBe(1);

    // Segundo envio do mesmo prompt: cache devolve a mesma imagem.
    const again = await postJson<{ jobId: string }>(server.base, '/api/generation/avatar', {
      prompt: 'Concierge de farmácia, pele realista, poros visíveis',
    });
    const doneAgain = await pollStatus<{ status: string; imageUrl?: string }>(
      server.base,
      `/api/generation/status/${again.body.jobId}`,
    );
    expect(doneAgain.imageUrl).toBe(done.imageUrl);
  });

  it('anima lip-sync: áudio+imagem viram job com vídeo', async () => {
    const server = servers[0];
    const created = await postJson<{ jobId: string }>(server.base, '/api/animation/lip-sync', {
      audioBase64: 'AAAA',
      imageUrl: 'https://example.invalid/avatar.png',
    });
    expect(created.status).toBe(202);

    const done = await pollStatus<{ status: string; videoUrl?: string }>(
      server.base,
      `/api/animation/status/${created.body.jobId}`,
    );
    expect(done.status).toBe('completed');
    expect(done.videoUrl?.startsWith('data:video/webm')).toBe(true);
  });

  it('valida prompt obrigatório e limite de 10MB', async () => {
    const server = servers[0];
    const noPrompt = await postJson(server.base, '/api/generation/avatar', {});
    expect(noPrompt.status).toBe(400);

    const huge = await postJson<{ error?: { code?: string } }>(server.base, '/api/vision/ocr', {
      imageBase64: 'A'.repeat(14_000_000),
    });
    expect(huge.status).toBe(413);
    expect(huge.body.error?.code).toBe('payload_too_large');
  });

  it('OCR desligado responde 503 honesto (nunca texto inventado como real)', async () => {
    const server = await startApp(new DisabledOcrProvider('Provedor de OCR não configurado: teste'));
    servers.push(server);
    const response = await postJson<{ error?: { code?: string } }>(server.base, '/api/vision/ocr', {
      imageBase64: 'AAAA',
    });
    expect(response.status).toBe(503);
    expect(response.body.error?.code).toBe('ocr_not_configured');
  });
});

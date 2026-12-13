/**
 * Fase 4 — handlers das ferramentas MCP contra a API interna fake
 * (fetch injetável): polling de jobs, resolução da imagem base,
 * fallback de status geração→animação e corpo do salvamento.
 */
import { describe, expect, it } from 'vitest';
import { animateAvatarLipsync } from '../mcp/tools/animation';
import { getAvatarStatus, saveGeneratedAvatar } from '../mcp/tools/avatar';
import { createInternalApiClient, type InternalApiClient } from '../mcp/tools/client';
import { generateAvatar } from '../mcp/tools/generation';
import { readProductLabel } from '../mcp/tools/vision';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type FakeHandler = (url: string, init?: RequestInit) => Response;

function fakeClient(handler: FakeHandler, baseUrl = 'http://fake.internal/api'): InternalApiClient {
  const fetchFn = (async (...args: unknown[]) =>
    handler(String(args[0]), args[1] as RequestInit | undefined)) as typeof fetch;
  return createInternalApiClient(baseUrl, fetchFn);
}

const fastPoll = { timeoutMs: 5_000, intervalMs: 1 };

describe('MCP tools — generate_avatar', () => {
  it('enfileira, faz polling e devolve a imagem; estilo realistic usa 1024x1024', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    let statusCalls = 0;
    const client = fakeClient((url, init) => {
      if (url.endsWith('/generation/avatar')) {
        bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return jsonResponse({ jobId: 'j1', status: 'queued' }, 202);
      }
      if (url.endsWith('/generation/status/j1')) {
        statusCalls += 1;
        return statusCalls === 1
          ? jsonResponse({ jobId: 'j1', status: 'processing' })
          : jsonResponse({ jobId: 'j1', status: 'completed', imageUrl: 'data:image/png;base64,IMG' });
      }
      return jsonResponse({ error: { code: 'not_found', message: 'rota?' } }, 404);
    });

    const result = await generateAvatar({ prompt: 'retrato de teste' }, client, fastPoll);
    expect(result).toEqual({ job_id: 'j1', image_url: 'data:image/png;base64,IMG', prompt: 'retrato de teste' });
    expect(bodies[0]).toMatchObject({ prompt: 'retrato de teste', width: 1024, height: 1024 });
  });

  it('job failed propaga o erro do servidor', async () => {
    const client = fakeClient((url) => {
      if (url.endsWith('/generation/avatar')) return jsonResponse({ jobId: 'j2', status: 'queued' }, 202);
      return jsonResponse({ jobId: 'j2', status: 'failed', error: 'Provedor não configurado.' });
    });
    await expect(generateAvatar({ prompt: 'x' }, client, fastPoll)).rejects.toThrow(/falhou.*não configurado/i);
  });
});

describe('MCP tools — animate_avatar_lipsync', () => {
  it('usa generatedImageUrl do avatar como imagem base', async () => {
    const posted: Array<Record<string, unknown>> = [];
    const client = fakeClient((url, init) => {
      if (url.endsWith('/avatars/av-1')) {
        return jsonResponse({ id: 'av-1', appearance: { src: '/portraits/clinical.jpg', generatedImageUrl: 'data:image/png;base64,GEN' } });
      }
      if (url.endsWith('/animation/lip-sync')) {
        posted.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return jsonResponse({ jobId: 'a1', status: 'queued' }, 202);
      }
      if (url.endsWith('/animation/status/a1')) {
        return jsonResponse({ jobId: 'a1', status: 'completed', videoUrl: 'data:video/webm;base64,VID' });
      }
      return jsonResponse({}, 404);
    });

    const result = await animateAvatarLipsync(
      { avatar_id: 'av-1', audio_base64: 'data:audio/wav;base64,AA==', emotion: 'happy' },
      client,
      fastPoll,
    );
    expect(result.video_url).toBe('data:video/webm;base64,VID');
    expect(posted[0].imageUrl).toBe('data:image/png;base64,GEN');
  });

  it('src relativo de preset vira URL absoluta da origem interna', async () => {
    const posted: Array<Record<string, unknown>> = [];
    const client = fakeClient(
      (url, init) => {
        if (url.endsWith('/avatars/av-2')) {
          return jsonResponse({ id: 'av-2', appearance: { src: '/portraits/copper.jpg' } });
        }
        if (url.endsWith('/animation/lip-sync')) {
          posted.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return jsonResponse({ jobId: 'a2', status: 'queued' }, 202);
        }
        return jsonResponse({ jobId: 'a2', status: 'completed', videoUrl: 'v' });
      },
      'http://api:3001/api',
    );
    await animateAvatarLipsync({ avatar_id: 'av-2', audio_base64: 'AA==' }, client, fastPoll);
    expect(posted[0].imageUrl).toBe('http://api:3001/portraits/copper.jpg');
  });
});

describe('MCP tools — read_product_label / save / status', () => {
  it('read_product_label devolve textos e texto reunido', async () => {
    const client = fakeClient((url) => {
      if (url.endsWith('/vision/ocr')) {
        return jsonResponse({
          texts: [
            { text: 'Dipirona 500 mg', confidence: 0.94, bbox: [0, 0, 120, 30] },
            { text: '20 comprimidos', confidence: 0.88, bbox: [0, 40, 110, 30] },
          ],
        });
      }
      return jsonResponse({}, 404);
    });
    const result = await readProductLabel({ image_base64: 'AAAA' }, client);
    expect(result.count).toBe(2);
    expect(result.text).toContain('Dipirona 500 mg');
    expect(result.texts[0].confidence).toBeCloseTo(0.94);
  });

  it('save_generated_avatar monta appearance/personalidade a partir dos metadados', async () => {
    const posted: Array<Record<string, unknown>> = [];
    const client = fakeClient((url, init) => {
      posted.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      void url;
      return jsonResponse({ id: 'av-9', name: 'Íris · concierge de farmácia' }, 201);
    });
    const result = await saveGeneratedAvatar(
      {
        image_url: 'data:image/png;base64,IMG',
        name: 'Íris · concierge de farmácia',
        metadata: { role: 'concierge de farmácia', description: 'teste', traits: ['acolhedora', 42] as never },
      },
      client,
    );
    expect(result.avatar_id).toBe('av-9');
    expect(posted[0]).toMatchObject({
      appearance: { generatedImageUrl: 'data:image/png;base64,IMG' },
      personality: { role: 'concierge de farmácia' },
    });
  });

  it('get_avatar_status cai da geração (404) para a animação', async () => {
    const client = fakeClient((url) => {
      if (url.includes('/generation/status/')) {
        return jsonResponse({ error: { code: 'not_found', message: 'não achou' } }, 404);
      }
      return jsonResponse({ jobId: 'a7', status: 'completed', videoUrl: 'data:video/webm;base64,V' });
    });
    const result = await getAvatarStatus({ job_id: 'a7' }, client);
    expect(result.kind).toBe('animation');
    expect(result.video_url).toContain('data:video/webm');
  });
});

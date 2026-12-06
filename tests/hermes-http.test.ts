import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDefaultAvatar } from '../server/src/avatar-schema';
import { config } from '../server/src/config';
import { getOrchestrator } from '../server/src/orchestrator';
import { HermesError, HermesOrchestrator } from '../server/src/orchestrator/hermes';
import type { OrchestratorInput } from '../server/src/orchestrator/types';

type MutableHermesConfig = { baseUrl: string; chatPath: string; apiKey: string };
const hermesConfig = config.hermes as unknown as MutableHermesConfig;

let server: Server;
let mode: 'ok' | 'error' | 'plain-text' = 'ok';
let lastRequest: {
  url: string | undefined;
  authorization: string | undefined;
  body: Record<string, unknown>;
} = { url: undefined, authorization: undefined, body: {} };
let original: MutableHermesConfig;

function input(overrides: Partial<OrchestratorInput> = {}): OrchestratorInput {
  return {
    message: 'Qual é o horário de atendimento?',
    avatar: createDefaultAvatar({ name: 'Aurora', personality: { role: 'Recepcionista', tone: 'acolhedor', instructions: 'Seja breve.', expressivity: 0.7 } }),
    language: 'pt-BR',
    history: [
      { role: 'user', content: 'Bom dia', at: new Date().toISOString() },
      { role: 'user', content: 'Qual é o horário de atendimento?', at: new Date().toISOString() },
    ],
    systemPrompt: 'Você é Aurora.',
    facts: ['O nome do usuário é Marina.'],
    sessionId: 'sessao-abc',
    ...overrides,
  };
}

beforeAll(async () => {
  original = { ...hermesConfig };
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      lastRequest = {
        url: request.url,
        authorization: request.headers.authorization,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
      };

      if (mode === 'error') {
        response.statusCode = 503;
        response.end('capacidade esgotada');
        return;
      }
      if (mode === 'plain-text') {
        response.end('isto não é JSON');
        return;
      }
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ reply: 'Atendemos de segunda a sexta, das 8h às 18h.', emotion: 'happy' }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  hermesConfig.baseUrl = `http://127.0.0.1:${port}`;
  hermesConfig.chatPath = '/v1/chat';
  hermesConfig.apiKey = 'chave-de-teste-nao-real';
});

afterAll(async () => {
  Object.assign(hermesConfig, original);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('HermesOrchestrator sobre HTTP real', () => {
  it('envia o contrato documentado e interpreta a resposta', async () => {
    mode = 'ok';
    const result = await new HermesOrchestrator().respond(input());

    expect(result.reply).toContain('segunda a sexta');
    expect(result.emotion).toBe('happy');

    expect(lastRequest.url).toBe('/v1/chat');
    expect(lastRequest.authorization).toBe('Bearer chave-de-teste-nao-real');

    const body = lastRequest.body as {
      messages: Array<{ role: string; content: string }>;
      language: string;
      session: { id: string };
      avatar: { name: string };
      tools: Array<{ name: string }>;
      facts: string[];
    };
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('Aurora');
    expect(body.messages[body.messages.length - 1].content).toContain('horário de atendimento');
    expect(body.language).toBe('pt-BR');
    expect(body.session.id).toBe('sessao-abc');
    expect(body.avatar.name).toBe('Aurora');
    expect(body.tools.map((tool) => tool.name)).toContain('calculate');
    expect(body.facts).toContain('O nome do usuário é Marina.');
  });

  it('transforma erro HTTP em HermesError explícito (sem inventar resposta)', async () => {
    mode = 'error';
    await expect(new HermesOrchestrator().respond(input())).rejects.toMatchObject({
      name: 'HermesError',
      code: 'hermes_http_error',
    });
  });

  it('rejeita resposta que não é JSON', async () => {
    mode = 'plain-text';
    await expect(new HermesOrchestrator().respond(input())).rejects.toMatchObject({
      code: 'hermes_invalid_json',
    });
  });

  it('reporta host inalcançável sem derrubar exceção não tratada', async () => {
    const previous = hermesConfig.baseUrl;
    hermesConfig.baseUrl = 'http://127.0.0.1:65500';
    try {
      await expect(new HermesOrchestrator().respond(input())).rejects.toBeInstanceOf(HermesError);
    } finally {
      hermesConfig.baseUrl = previous;
      mode = 'ok';
    }
  });

  it('seleciona o provedor conforme configuração', () => {
    expect(getOrchestrator().id).toBe('hermes');
  });
});

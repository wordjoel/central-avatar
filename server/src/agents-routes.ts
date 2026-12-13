import express, { type NextFunction, type Request, type Response } from 'express';
import { createInternalApiClient } from '../../mcp/tools/client';
import { orchestrateCommand, type OrchestrateEvent } from '../../agents/orchestrator/index';
import { sharedContextManager } from '../../agents/memory/context_manager';
import { createTtsProvider, type TtsProvider } from '../../services/tts/src/ttsClient';
import { config } from './config';

/**
 * Rotas de agentes (Fase 4): POST /api/agents/orchestrate recebe um comando
 * em linguagem natural e responde Server-Sent Events com o raciocínio e o
 * progresso do orquestrador em tempo real, terminando com o resultado
 * (avatar_id, imagem, vídeo). GET /api/agents/status é um health-check leve.
 *
 * O orquestrador roda neste processo e chama a própria API internamente
 * (INTERNAL_API_URL, ou 127.0.0.1:PORT em dev) reutilizando as rotas da
 * Fase 2/3 — nenhum with de negócio é duplicado aqui.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip ?? 'unknown';
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    res.status(429).json({
      error: { code: 'rate_limited', message: 'Muitas orquestrações por minuto. Aguarde e tente de novo.' },
    });
    return;
  }
  recent.push(now);
  hits.set(key, recent);
  next();
}

let ttsProvider: TtsProvider | null = null;
function getTtsProvider(): TtsProvider {
  if (!ttsProvider) {
    ttsProvider = createTtsProvider({
      TTS_PROVIDER: config.ai.ttsProvider,
      TTS_SERVICE_URL: config.ai.ttsServiceUrl,
      TTS_VOICE: config.ai.ttsVoice,
      EDGE_TTS_PYTHON: config.ai.edgeTtsPython,
    });
  }
  return ttsProvider;
}

export function createAgentsRouter(): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));

  router.get('/agents/status', (_req, res) => {
    res.json({
      status: 'ok',
      ttsProvider: getTtsProvider().id,
      sessions: sharedContextManager.sessionCount,
      internalApi: config.internalApiUrl || `http://127.0.0.1:${config.port}/api`,
    });
  });

  router.post('/agents/orchestrate', rateLimit, async (req, res) => {
    const body = (req.body ?? {}) as { command?: unknown; sessionId?: unknown };
    const command = typeof body.command === 'string' ? body.command.trim().slice(0, 2000) : '';
    if (!command) {
      res.status(400).json({
        error: { code: 'invalid_command', message: 'Envie { "command": "..." } com o comando em linguagem natural.' },
      });
      return;
    }
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : undefined;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });
    const emit = (event: OrchestrateEvent) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      const client = createInternalApiClient(
        config.internalApiUrl || `http://127.0.0.1:${config.port}/api`,
      );
      // O orquestrador emite o evento `result` ao concluir; aqui só aguardamos.
      await orchestrateCommand(
        command,
        { client, tts: getTtsProvider(), memory: sharedContextManager },
        emit,
        { sessionId },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro inesperado no orquestrador.';
      emit({ type: 'error', message });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  return router;
}

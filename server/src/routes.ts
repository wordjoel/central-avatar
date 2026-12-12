import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { LANGUAGES, type ChatMessage, type ChatRequest, type ChatResponse, type RuntimeInfo } from '../../packages/api-contracts/src/index';
import { normalizeAvatarInput } from './avatar-schema';
import { config } from './config';
import { buildContext } from './memory';
import { getOrchestrator, getProviderStatus, HermesError } from './orchestrator';
import { pipelineOverview, rendererOverview, rendererRuntime } from './renderers';
import {
  appendMessage,
  clearConversations,
  createConversation,
  deleteAvatar,
  deleteConversation,
  getAvatar,
  getConversation,
  listAvatars,
  listConversations,
  storeStats,
  upsertAvatar,
} from './store';

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

function asString(value: unknown, maxLength = 200): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

// ── Limite simples de requisições para o endpoint de conversa ────────────────
const hits = new Map<string, { count: number; resetAt: number }>();

function chatLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip ?? 'unknown';
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + config.rateLimit.windowMs });
    next();
    return;
  }
  if (entry.count >= config.rateLimit.max) {
    sendError(res, 429, 'rate_limited', 'Muitas mensagens em pouco tempo. Aguarde um instante.');
    return;
  }
  entry.count += 1;
  next();
}

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!config.adminToken) {
    sendError(res, 503, 'admin_disabled', 'ADMIN_TOKEN não configurado: rotas administrativas estão desativadas.');
    return;
  }
  const provided = req.header('x-admin-token') ?? '';
  if (!tokenMatches(provided, config.adminToken)) {
    sendError(res, 401, 'unauthorized', 'Token administrativo inválido.');
    return;
  }
  next();
}

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', app: config.app.name, version: config.app.version, at: new Date().toISOString() });
  });

  router.get('/provider', (_req, res) => {
    res.json(getProviderStatus());
  });

  router.get('/languages', (_req, res) => {
    res.json({ languages: LANGUAGES, default: 'pt-BR' });
  });

  router.get('/runtime', async (_req, res, next) => {
    try {
      const stats = await storeStats();
      const info: RuntimeInfo = {
        appName: config.app.name,
        version: config.app.version,
        node: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        avatars: stats.avatars,
        conversations: stats.conversations,
        messages: stats.messages,
        provider: getProviderStatus(),
        renderer: rendererRuntime(),
        capabilities: {
          stt: 'browser-webspeech',
          tts: 'browser-webspeech',
          streaming: 'not-implemented',
          memory: 'file-json',
        },
      };
      res.json(info);
    } catch (error) {
      next(error);
    }
  });

  // ── Renderizadores e pipeline ─────────────────────────────────────────────
  router.get('/renderers', (_req, res) => {
    res.json(rendererOverview());
  });

  router.get('/pipeline', (_req, res) => {
    res.json(pipelineOverview());
  });

  // ── Avatares ──────────────────────────────────────────────────────────────
  router.get('/avatars', async (_req, res, next) => {
    try {
      res.json({ avatars: await listAvatars() });
    } catch (error) {
      next(error);
    }
  });

  router.get('/avatars/:id', async (req, res, next) => {
    try {
      const avatar = await getAvatar(req.params.id);
      if (!avatar) {
        sendError(res, 404, 'avatar_not_found', 'Avatar não encontrado.');
        return;
      }
      res.json(avatar);
    } catch (error) {
      next(error);
    }
  });

  router.post('/avatars', async (req, res, next) => {
    try {
      const avatar = normalizeAvatarInput(req.body);
      await upsertAvatar(avatar);
      res.status(201).json(avatar);
    } catch (error) {
      next(error);
    }
  });

  router.put('/avatars/:id', async (req, res, next) => {
    try {
      const existing = await getAvatar(req.params.id);
      if (!existing) {
        sendError(res, 404, 'avatar_not_found', 'Avatar não encontrado.');
        return;
      }
      const avatar = normalizeAvatarInput(req.body, existing);
      await upsertAvatar(avatar);
      res.json(avatar);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/avatars/:id', async (req, res, next) => {
    try {
      const removed = await deleteAvatar(req.params.id);
      if (!removed) {
        sendError(res, 404, 'avatar_not_found', 'Avatar não encontrado.');
        return;
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // ── Conversa ──────────────────────────────────────────────────────────────
  router.post('/chat', chatLimiter, async (req, res, next) => {
    const startedAt = performance.now();
    try {
      const body = (req.body ?? {}) as Partial<ChatRequest>;
      const message = asString(body.message, 2000).trim();
      if (message === '') {
        sendError(res, 400, 'invalid_message', 'O campo message é obrigatório.');
        return;
      }

      const avatarId = asString(body.avatarId, 64);
      const avatar = avatarId ? await getAvatar(avatarId) : (await listAvatars())[0];
      if (!avatar) {
        sendError(res, 404, 'avatar_not_found', 'Nenhum avatar disponível para esta conversa.');
        return;
      }

      let conversation = body.sessionId ? await getConversation(asString(body.sessionId, 64)) : null;
      if (conversation && conversation.avatarId !== avatar.id) conversation = null;
      if (!conversation) {
        conversation = await createConversation({
          avatarId: avatar.id,
          avatarName: avatar.name,
          language: body.language ?? avatar.voice.language,
        });
      }

      const userMessage: ChatMessage = { role: 'user', content: message, at: new Date().toISOString() };
      await appendMessage(conversation.id, userMessage);

      const withHistory = (await getConversation(conversation.id)) ?? conversation;
      const context = buildContext(withHistory, avatar);
      const orchestrator = getOrchestrator();

      let output;
      try {
        output = await orchestrator.respond({
          message,
          avatar,
          language: withHistory.language,
          history: context.messages,
          systemPrompt: context.systemPrompt,
          facts: context.facts,
          sessionId: withHistory.id,
        });
      } catch (error) {
        if (error instanceof HermesError) {
          sendError(res, error.status, error.code, error.message);
          return;
        }
        throw error;
      }

      await appendMessage(conversation.id, {
        role: 'assistant',
        content: output.reply,
        at: new Date().toISOString(),
      });

      const payload: ChatResponse = {
        conversationId: conversation.id,
        reply: output.reply,
        provider: orchestrator.id,
        emotion: output.emotion,
        latencyMs: Math.round(performance.now() - startedAt),
        contextMessages: context.messages.length,
        toolCalls: output.toolCalls,
      };
      res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  // ── Histórico ─────────────────────────────────────────────────────────────
  router.get('/conversations', async (_req, res, next) => {
    try {
      const conversations = await listConversations();
      res.json({
        conversations: conversations.map((conversation) => ({
          ...conversation,
          messages: conversation.messages.slice(-4),
          messageCount: conversation.messages.length,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/conversations/:id', async (req, res, next) => {
    try {
      const conversation = await getConversation(req.params.id);
      if (!conversation) {
        sendError(res, 404, 'conversation_not_found', 'Conversa não encontrada.');
        return;
      }
      res.json(conversation);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/conversations/:id', async (req, res, next) => {
    try {
      const removed = await deleteConversation(req.params.id);
      if (!removed) {
        sendError(res, 404, 'conversation_not_found', 'Conversa não encontrada.');
        return;
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // ── Administração ─────────────────────────────────────────────────────────
  router.get('/admin/overview', requireAdmin, async (_req, res, next) => {
    try {
      res.json({
        runtime: {
          app: config.app.name,
          version: config.app.version,
          node: process.version,
          uptimeSeconds: Math.round(process.uptime()),
          dataDir: config.dataDir,
          staticDir: config.staticDir,
          staticBuilt: config.staticDir !== '',
        },
        stats: await storeStats(),
        provider: getProviderStatus(),
        hermesMode: config.hermes.mode,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/admin/conversations', requireAdmin, async (_req, res, next) => {
    try {
      const removed = await clearConversations();
      res.json({ removed });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function str(name: string, fallback = ''): string {
  const raw = process.env[name];
  return raw === undefined ? fallback : raw.trim();
}

const config = {
  port: num('PORT', 8787),
  host: str('HOST', '0.0.0.0'),
  dataDir: path.resolve(process.cwd(), str('DATA_DIR', './data')),
  staticDir: path.join(process.cwd(), 'dist'),
  corsOrigin: str('CORS_ORIGIN'),
  adminToken: str('ADMIN_TOKEN'),
  rateLimit: {
    windowMs: num('RATE_LIMIT_WINDOW_MS', 60_000),
    max: num('RATE_LIMIT_MAX', 60),
  },
  hermes: {
    mode: (str('HERMES_MODE', 'auto') as 'auto' | 'hermes' | 'local') || 'auto',
    baseUrl: str('HERMES_BASE_URL').replace(/\/+$/, ''),
    apiKey: str('HERMES_API_KEY'),
    chatPath: str('HERMES_CHAT_PATH', '/v1/chat') || '/v1/chat',
    model: str('HERMES_MODEL'),
    timeoutMs: num('HERMES_TIMEOUT_MS', 20_000),
  },
  renderer: {
    id: str('AVATAR_RENDERER', 'client-warp') || 'client-warp',
    remoteUrl: str('AVATAR_RENDERER_URL').replace(/\/+$/, ''),
  },
  app: {
    name: 'Central ON Avatar',
    version: '0.1.0',
    organization: 'ON — Oliveira Nascimento',
  },
} as const;

function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  if (config.corsOrigin) {
    app.use(cors({ origin: config.corsOrigin, methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
  }

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Runtime info
  app.get('/api/runtime', (_req, res) => {
    res.json({
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      config: {
        port: config.port,
        hermesMode: config.hermes.mode,
        renderer: config.renderer.id,
      },
    });
  });

  // Languages
  app.get('/api/languages', (_req, res) => {
    res.json([
      { code: 'pt-BR', name: 'Português (Brasil)', nativeName: 'Português (Brasil)' },
      { code: 'en-US', name: 'English (US)', nativeName: 'English (US)' },
      { code: 'es-ES', name: 'Español (España)', nativeName: 'Español (España)' },
      { code: 'fr-FR', name: 'Français (France)', nativeName: 'Français (France)' },
    ]);
  });

  // Avatars
  app.get('/api/avatars', (_req, res) => {
    res.json([
      { id: 'kenji', name: 'Kenji', description: 'Avatar masculino japonês', portrait: '/portraits/kenji.jpg' },
      { id: 'naia', name: 'Naia', description: 'Avatar feminina brasileira', portrait: '/portraits/naia.jpg' },
    ]);
  });

  app.post('/api/avatars', (req, res) => {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: { code: 'validation_error', message: 'Nome é obrigatório' } });
    const avatar = { id: crypto.randomUUID(), name, description: description || '', createdAt: new Date().toISOString() };
    res.status(201).json(avatar);
  });

  // Conversations
  app.get('/api/conversations', (_req, res) => {
    res.json([]);
  });

  app.post('/api/conversations', (req, res) => {
    const { avatarId, language } = req.body || {};
    const conversation = { id: crypto.randomUUID(), avatarId, language: language || 'pt-BR', messages: [], createdAt: new Date().toISOString() };
    res.status(201).json(conversation);
  });

  // Serve static files
  const { existsSync } = require('node:fs');
  if (existsSync(config.staticDir)) {
    app.use(express.static(config.staticDir, { index: 'index.html', maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) { next(); return; }
      res.sendFile(path.join(config.staticDir, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Rota não encontrada.' } });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : 'Erro interno inesperado.';
    console.error('[central-on-avatar] erro não tratado:', message);
    res.status(500).json({ error: { code: 'internal_error', message: 'Erro interno no servidor.' } });
  });

  return app;
}

const app = createApp();

export default app;
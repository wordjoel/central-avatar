import { existsSync } from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config';
import { createApiRouter } from './routes';
import { buildAiServices } from './ai-services';
import { createAiRouter } from './ai-routes';
import { createAgentsRouter } from './agents-routes';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  // Fase 3: rotas de IA antes do parser global — elas próprias
  // sobem o limite (base64 de mídia) apenas no router de IA.
  const aiServices = buildAiServices();
  app.use('/api', createAiRouter(aiServices));

  // Fase 4: orquestrador de agentes (SSE) — parser próprio e pequeno.
  app.use('/api', createAgentsRouter());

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

  app.use('/api', createApiRouter());

  if (existsSync(config.staticDir)) {
    app.use(express.static(config.staticDir, { index: 'index.html', maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(config.staticDir, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Rota não encontrada.' } });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : 'Erro interno inesperado.';
    // Não vaza stack trace nem detalhes internos para o cliente.
    console.error('[central-on-avatar] erro não tratado:', message);
    res.status(500).json({ error: { code: 'internal_error', message: 'Erro interno no servidor.' } });
  });

  return app;
}

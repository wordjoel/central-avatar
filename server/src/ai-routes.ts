import express, { Router, type Request, type Response } from 'express';
import type {
  AnimationStatusResponse,
  CreateAnimationRequest,
  CreateGenerationRequest,
  GenerationStatusResponse,
  OcrRequest,
  OcrResponse,
} from '../../packages/api-contracts/src/index';
import type { OcrProvider } from '../../services/vision/src/ocrService';
import type { JobQueueService } from '../../services/queue/src/queue';

const MAX_BYTES = 10 * 1024 * 1024; // 10MB decodificado (imagem/áudio)

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

function asString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

/** Remove prefixo data URI e mede o tamanho decodificado de um base64. */
function decodedSize(base64: string): number {
  const raw = base64.includes(',') && base64.startsWith('data:') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const padding = raw.endsWith('==') ? 2 : raw.endsWith('=') ? 1 : 0;
  return Math.floor((raw.length * 3) / 4) - padding;
}

function isBase64Like(value: string): boolean {
  const raw = value.includes(',') && value.startsWith('data:') ? value.slice(value.indexOf(',') + 1) : value;
  return raw.length > 0 && /^[A-Za-z0-9+/=\s]+$/.test(raw);
}

/** Valida um campo base64: retorna mensagem de erro ou null. */
function validateBase64Field(value: string, label: string): string | null {
  if (!isBase64Like(value)) return `O campo ${label} deve ser base64 válido (data URI ou cru).`;
  if (decodedSize(value) > MAX_BYTES) return `O campo ${label} excede o limite de 10MB.`;
  return null;
}

function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampNum(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, value));
}

// Limite simples anti-abuso para jobs pesados (10/min/IP).
const hits = new Map<string, { count: number; resetAt: number }>();
function aiLimiter(req: Request, res: Response, next: () => void): void {
  const key = req.ip ?? 'unknown';
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= 10) {
    sendError(res, 429, 'rate_limited', 'Muitas requisições de IA. Aguarde um minuto e tente novamente.');
    return;
  }
  entry.count += 1;
  next();
}

export interface AiRouterDeps {
  queue: JobQueueService;
  ocr: OcrProvider;
}

/**
 * Rotas dos serviços de IA (Fase 3), montadas sob /api em app.ts:
 *   POST /api/generation/avatar        -> {jobId, status}
 *   GET  /api/generation/status/:jobId
 *   POST /api/animation/lip-sync       -> {jobId, status}
 *   GET  /api/animation/status/:jobId
 *   POST /api/vision/ocr               -> {texts} (síncrono)
 */
export function createAiRouter(deps: AiRouterDeps): Router {
  const router = Router();

  // Base64 de imagem/áudio até ~10MB decodificado → teto de parser maior,
  // restrito a este router (montado antes do parser global de 256kb em app.ts).
  router.use(express.json({ limit: '15mb' }));

  router.post('/generation/avatar', aiLimiter, async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Partial<CreateGenerationRequest>;
      const prompt = asString(body.prompt, 2000).trim();
      if (!prompt) {
        sendError(res, 400, 'invalid_prompt', 'O campo prompt é obrigatório.');
        return;
      }
      const reference = typeof body.reference === 'string' ? body.reference : undefined;
      if (reference && !reference.startsWith('http://') && !reference.startsWith('https://')) {
        const referenceError = validateBase64Field(reference, 'reference');
        if (referenceError) {
          sendError(res, 413, 'payload_too_large', referenceError);
          return;
        }
      }
      const job = await deps.queue.submit('generation', {
        prompt,
        negativePrompt: asString(body.negativePrompt, 1000) || undefined,
        reference,
        guidanceScale: clampNum(body.guidanceScale, 0, 30),
        numInferenceSteps: clampInt(body.numInferenceSteps, 1, 100),
        width: clampInt(body.width, 256, 2048),
        height: clampInt(body.height, 256, 2048),
        saveAsAvatar: body.saveAsAvatar === true,
        avatarName: asString(body.avatarName, 60) || undefined,
      });
      res.status(202).json({ jobId: job.id, status: job.status });
    } catch (error) {
      next(error);
    }
  });

  router.get('/generation/status/:jobId', async (req, res, next) => {
    try {
      const job = await deps.queue.getJob(req.params.jobId);
      if (!job || job.kind !== 'generation') {
        sendError(res, 404, 'job_not_found', 'Job de geração não encontrado.');
        return;
      }
      const payload: GenerationStatusResponse = {
        jobId: job.id,
        status: job.status,
        imageUrl: job.status === 'completed' ? job.resultUrl : undefined,
        error: job.status === 'failed' ? job.error : undefined,
      };
      res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  router.post('/animation/lip-sync', aiLimiter, async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Partial<CreateAnimationRequest>;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl : '';
      if (!audioBase64) {
        sendError(res, 400, 'invalid_audio', 'O campo audioBase64 é obrigatório.');
        return;
      }
      if (!imageUrl) {
        sendError(res, 400, 'invalid_image', 'O campo imageUrl é obrigatório.');
        return;
      }
      const audioError = validateBase64Field(audioBase64, 'audioBase64');
      if (audioError) {
        sendError(res, 413, 'payload_too_large', audioError);
        return;
      }
      const job = await deps.queue.submit('animation', { audioBase64, imageUrl });
      res.status(202).json({ jobId: job.id, status: job.status });
    } catch (error) {
      next(error);
    }
  });

  router.get('/animation/status/:jobId', async (req, res, next) => {
    try {
      const job = await deps.queue.getJob(req.params.jobId);
      if (!job || job.kind !== 'animation') {
        sendError(res, 404, 'job_not_found', 'Job de animação não encontrado.');
        return;
      }
      const payload: AnimationStatusResponse = {
        jobId: job.id,
        status: job.status,
        videoUrl: job.status === 'completed' ? job.resultUrl : undefined,
        error: job.status === 'failed' ? job.error : undefined,
      };
      res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  router.post('/vision/ocr', aiLimiter, async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Partial<OcrRequest>;
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
      if (!imageBase64) {
        sendError(res, 400, 'invalid_image', 'O campo imageBase64 é obrigatório.');
        return;
      }
      const imageError = validateBase64Field(imageBase64, 'imageBase64');
      if (imageError) {
        sendError(res, 413, 'payload_too_large', imageError);
        return;
      }
      try {
        const texts = await deps.ocr.recognize(imageBase64);
        const payload: OcrResponse = { texts };
        res.json(payload);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha no OCR.';
        if (message.includes('não configurado') || message.includes('não está definido')) {
          sendError(res, 503, 'ocr_not_configured', message);
        } else {
          sendError(res, 502, 'ocr_failed', message);
        }
      }
    } catch (error) {
      next(error);
    }
  });

  return router;
}

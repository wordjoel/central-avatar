import 'dotenv/config';
import path from 'node:path';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function str(name: string, fallback = ''): string {
  const raw = process.env[name];
  return raw === undefined ? fallback : raw.trim();
}

const rootDir = process.cwd();

export type HermesMode = 'auto' | 'hermes' | 'local';

export const config = {
  rootDir,
  port: num('PORT', 8787),
  host: str('HOST', '0.0.0.0'),
  dataDir: path.resolve(rootDir, str('DATA_DIR', './data')),
  staticDir: path.join(rootDir, 'dist'),
  corsOrigin: str('CORS_ORIGIN'),
  adminToken: str('ADMIN_TOKEN'),
  rateLimit: {
    windowMs: num('RATE_LIMIT_WINDOW_MS', 60_000),
    max: num('RATE_LIMIT_MAX', 60),
  },
  hermes: {
    mode: (str('HERMES_MODE', 'auto') as HermesMode) || 'auto',
    baseUrl: str('HERMES_BASE_URL').replace(/\/+$/, ''),
    apiKey: str('HERMES_API_KEY'),
    chatPath: str('HERMES_CHAT_PATH', '/v1/chat') || '/v1/chat',
    model: str('HERMES_MODEL'),
    timeoutMs: num('HERMES_TIMEOUT_MS', 20_000),
  },
  renderer: {
    /** client-warp | mock | remote */
    id: str('AVATAR_RENDERER', 'client-warp') || 'client-warp',
    remoteUrl: str('AVATAR_RENDERER_URL').replace(/\/+$/, ''),
  },
  /** Fase 3 — serviços de IA. Vazios = provedores desligados (estado honesto). */
  ai: {
    redisUrl: str('REDIS_URL'),
    generationProvider: str('GENERATION_PROVIDER'),
    generationServiceUrl: str('GENERATION_SERVICE_URL'),
    animationProvider: str('ANIMATION_PROVIDER'),
    animationServiceUrl: str('ANIMATION_SERVICE_URL'),
    ocrProvider: str('OCR_PROVIDER'),
    ocrServiceUrl: str('OCR_SERVICE_URL'),
    useGpu: str('USE_GPU', 'false').toLowerCase() === 'true',
    /** Fase 4 — TTS do orquestrador de agentes (vazio = desligado). */
    ttsProvider: str('TTS_PROVIDER'),
    ttsServiceUrl: str('TTS_SERVICE_URL').replace(/\/+$/, ''),
    ttsVoice: str('TTS_VOICE'),
    edgeTtsPython: str('EDGE_TTS_PYTHON', 'python'),
  },
  /** Fase 4 — base da própria API para chamadas internas (MCP/orquestrador). */
  internalApiUrl: str('INTERNAL_API_URL').replace(/\/+$/, ''),
  app: {
    name: 'Central ON Avatar',
    version: '0.1.0',
    organization: 'ON — Oliveira Nascimento',
  },
} as const;

export type AppConfig = typeof config;

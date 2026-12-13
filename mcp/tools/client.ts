/**
 * Cliente HTTP interno para a API do Central ON Avatar (Fase 4).
 *
 * Usado pelas ferramentas MCP (mcp/tools/) e pelo orquestrador (agents/):
 * ambos falam com a API real da Fase 2/3 (`/generation/*`, `/animation/*`,
 * `/vision/*`, `/avatars/*`) em vez de duplicar a lógica dos serviços.
 *
 * Base: INTERNAL_API_URL (ex.: http://api:3001/api no Docker) com fallback
 * para http://127.0.0.1:${PORT}/api em desenvolvimento local.
 */
export interface InternalApiClient {
  baseUrl: string;
  fetchFn: typeof fetch;
}

export function createInternalApiClient(baseUrl?: string, fetchFn: typeof fetch = fetch): InternalApiClient {
  const raw = (
    baseUrl ??
    process.env.INTERNAL_API_URL ??
    `http://127.0.0.1:${process.env.PORT ?? '8787'}/api`
  ).replace(/\/+$/, '');
  return { baseUrl: raw, fetchFn };
}

export class InternalApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'InternalApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiJson<T>(
  client: InternalApiClient,
  method: string,
  route: string,
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await client.fetchFn(`${client.baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new InternalApiError(
      `Não foi possível falar com a API interna em ${client.baseUrl}. Ela está no ar?`,
      0,
      'network_error',
    );
  }
  const text = await response.text().catch(() => '');
  const payload = text ? (JSON.parse(text) as { error?: { code?: string; message?: string } }) : null;
  if (!response.ok) {
    throw new InternalApiError(
      payload?.error?.message ?? `Falha na requisição (HTTP ${response.status}) em ${route}.`,
      response.status,
      payload?.error?.code ?? 'request_failed',
    );
  }
  return payload as T;
}

export interface PollOptions {
  timeoutMs?: number;
  intervalMs?: number;
  onTick?: (status: string) => void;
}

/** Polling simples de job assíncrono até completed/failed/timeout. */
export async function pollUntilCompleted<T extends { status: string; error?: string }>(
  fetchStatus: () => Promise<T>,
  label: string,
  options: PollOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 300_000;
  const intervalMs = options.intervalMs ?? 2_000;
  const startedAt = Date.now();
  for (;;) {
    const current = await fetchStatus();
    options.onTick?.(current.status);
    if (current.status === 'completed') return current;
    if (current.status === 'failed') {
      throw new Error(`${label} falhou: ${current.error ?? 'erro não informado pelo servidor.'}`);
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Tempo limite (${Math.round(timeoutMs / 1000)}s) aguardando ${label}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

import type { AiJobStatus } from '../../../packages/api-contracts/src/index';

/** Superfície mínima do cliente Redis usada aqui (compatível v4/v5). */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { EX: number }): Promise<unknown>;
  lPush(key: string, value: string): Promise<number>;
  brPop(key: string, timeoutSeconds: number): Promise<{ key: string; element: string } | null>;
  on(event: 'error', listener: (error: Error) => void): RedisLike;
  duplicate(): RedisLike;
  connect(): Promise<void>;
}

export type AiJobKind = 'generation' | 'animation';

export interface JobRecord {
  id: string;
  kind: AiJobKind;
  status: AiJobStatus;
  payload: Record<string, unknown>;
  resultUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobStore {
  create(record: JobRecord): Promise<void>;
  get(id: string): Promise<JobRecord | null>;
  update(id: string, patch: Partial<Pick<JobRecord, 'status' | 'resultUrl' | 'error'>>): Promise<void>;
}

const JOB_TTL_SECONDS = 3600;

function now(): string {
  return new Date().toISOString();
}

/** Armazenamento em memória — padrão sem Redis (dev/testes/single-process). */
export class InMemoryJobStore implements JobStore {
  private readonly jobs = new Map<string, JobRecord>();

  async create(record: JobRecord): Promise<void> {
    this.jobs.set(record.id, { ...record });
  }

  async get(id: string): Promise<JobRecord | null> {
    const found = this.jobs.get(id);
    return found ? { ...found } : null;
  }

  async update(id: string, patch: Partial<Pick<JobRecord, 'status' | 'resultUrl' | 'error'>>): Promise<void> {
    const found = this.jobs.get(id);
    if (!found) return;
    Object.assign(found, patch, { updatedAt: now() });
  }
}

/**
 * Armazenamento no Redis (`job:<id>` → JSON, TTL 1h) — usado quando
 * REDIS_URL está configurado (worker + api em processos separados).
 */
export class RedisJobStore implements JobStore {
  constructor(private readonly client: RedisLike) {}

  private key(id: string): string {
    return `job:${id}`;
  }

  async create(record: JobRecord): Promise<void> {
    await this.client.set(this.key(record.id), JSON.stringify(record), { EX: JOB_TTL_SECONDS });
  }

  async get(id: string): Promise<JobRecord | null> {
    const raw = await this.client.get(this.key(id));
    return raw ? (JSON.parse(raw) as JobRecord) : null;
  }

  async update(id: string, patch: Partial<Pick<JobRecord, 'status' | 'resultUrl' | 'error'>>): Promise<void> {
    const found = await this.get(id);
    if (!found) return;
    await this.create({ ...found, ...patch, updatedAt: now() });
  }
}

export function newJobId(): string {
  return crypto.randomUUID();
}

export function queuedRecord(kind: AiJobKind, payload: Record<string, unknown>): JobRecord {
  const at = now();
  return { id: newJobId(), kind, status: 'queued', payload, createdAt: at, updatedAt: at };
}

/**
 * Fase 2 — persistência real do CRUD contra o backend unificado.
 *
 * Sobe o app Express real (`createApp`) em porta efêmera com DATA_DIR
 * temporário, cria um avatar via POST /api/avatars e exige que ele esteja:
 * 1) na lista (GET /api/avatars),
 * 2) no registro individual (GET /api/avatars/:id),
 * 3) persistido em disco (store.json) — sobrevive a reload/restart do processo.
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let baseUrl = '';
let dataDir = '';
let server: { close: (cb?: (err?: Error) => void) => void } | null = null;

async function requestJson<T>(method: string, route: string, body?: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'central-avatar-test-'));
  process.env.DATA_DIR = dataDir;
  vi.resetModules();
  const { createApp } = await import('../server/src/app');
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const address = (server as unknown as { address: () => AddressInfo }).address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  delete process.env.DATA_DIR;
});

describe('persistência CRUD (backend unificado)', () => {
  it('cria avatar via POST e ele persiste no servidor e em disco', async () => {
    const created = await requestJson<{ id: string; name: string }>('POST', '/api/avatars', {
      name: 'Avatar Persistência Fase 2',
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBeTruthy();

    const fetched = await requestJson<{ id: string; name: string }>('GET', `/api/avatars/${created.body.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.name).toBe('Avatar Persistência Fase 2');

    const listed = await requestJson<{ avatars: Array<{ id: string }> }>('GET', '/api/avatars');
    expect(listed.body.avatars.some((avatar) => avatar.id === created.body.id)).toBe(true);

    const onDisk = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8')) as {
      avatars: Array<{ id: string; name: string }>;
    };
    expect(onDisk.avatars.some((avatar) => avatar.id === created.body.id && avatar.name === 'Avatar Persistência Fase 2')).toBe(true);
  });

  it('enxerga escrita externa no store.json (outro processo, ex.: worker de IA)', async () => {
    // Simula o worker gravando um avatar direto no disco: o cache em memória
    // da API precisa reler o arquivo quando o mtime muda, senão o avatar
    // gerado fica invisível até reiniciar a API.
    const file = path.join(dataDir, 'store.json');
    const onDisk = JSON.parse(await readFile(file, 'utf8')) as {
      avatars: Array<Record<string, unknown> & { name: string }>;
      conversations: unknown[];
    };
    const externo = { ...onDisk.avatars[0], id: 'avatar-worker-externo', name: 'Avatar do Worker' };
    onDisk.avatars.push(externo);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await writeFile(file, JSON.stringify(onDisk, null, 2), 'utf8');

    const listed = await requestJson<{ avatars: Array<{ id: string; name: string }> }>('GET', '/api/avatars');
    expect(listed.body.avatars.some((avatar) => avatar.id === 'avatar-worker-externo')).toBe(true);
  });

  it('responde 404 para avatar inexistente (contrato de erro único)', async () => {
    const missing = await requestJson<{ error: { code: string } }>('GET', '/api/avatars/inexistente-fase2');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('avatar_not_found');
  });
});

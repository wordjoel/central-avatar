import { mkdir } from 'node:fs/promises';
import { createApp } from './app';
import { config } from './config';
import { getProviderStatus } from './orchestrator';

async function main(): Promise<void> {
  await mkdir(config.dataDir, { recursive: true });

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    const provider = getProviderStatus();
    console.log(`[central-on-avatar] ${config.app.name} v${config.app.version}`);
    console.log(`[central-on-avatar] API em http://${config.host}:${config.port}/api`);
    console.log(`[central-on-avatar] dados em ${config.dataDir}`);
    console.log(`[central-on-avatar] orquestrador: ${provider.mode} — ${provider.detail}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`[central-on-avatar] encerrando (${signal})`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  console.error('[central-on-avatar] falha ao iniciar:', error);
  process.exit(1);
});

/**
 * Entry serverless (Vercel) — wrapper fino sobre o app Express real.
 *
 * Fase 2: o antigo stub duplicava rotas com dados fixos e divergia de
 * `server/src/app.ts`. A fonte da verdade é `createApp()`; este arquivo
 * apenas o exporta para a função serverless. Ver `vercel.json`
 * (`functions.api/index.ts.includeFiles: server/**`).
 */
import { createApp } from '../server/src/app';

const app = createApp();

export default app;

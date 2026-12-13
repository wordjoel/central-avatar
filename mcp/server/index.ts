/**
 * Servidor MCP do Central ON Avatar (Fase 4) — Streamable HTTP, stateless.
 *
 * Interface pública para qualquer LLM externo/interno controlar o Estúdio:
 * expõe as ferramentas de geração, animação, visão e CRUD que delegam para
 * a API interna (Fase 2/3) via mcp/tools/client.ts.
 *
 * Autenticação: se MCP_API_KEY estiver definida, toda requisição a /mcp
 * precisa do header `x-api-key` (ou `Authorization: Bearer <key>`). Sem a
 * variável, o servidor sobe em modo dev com um aviso explícito no log —
 * defina MCP_API_KEY no compose/ambiente para produção.
 *
 * Stateless: um McpServer novo por requisição (sessionIdGenerator undefined
 * + enableJsonResponse) — POST /mcp responde JSON-RPC puro, fácil de testar
 * com curl e de escalar horizontalmente.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { PORTRAIT_PRESETS } from '../../shared/portraits';
import { animateAvatarLipsync } from '../tools/animation';
import { getAvatarStatus, saveGeneratedAvatar } from '../tools/avatar';
import { createInternalApiClient, type InternalApiClient } from '../tools/client';
import { generateAvatar } from '../tools/generation';
import { readProductLabel } from '../tools/vision';

export const TOOL_NAMES = [
  'generate_avatar',
  'animate_avatar_lipsync',
  'read_product_label',
  'save_generated_avatar',
  'get_avatar_status',
] as const;

function jsonRpcError(res: Response, status: number, id: unknown, code: number, message: string): void {
  res.status(status).json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
}

function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  const apiKey = process.env.MCP_API_KEY ?? '';
  if (!apiKey) {
    next();
    return;
  }
  const provided = req.header('x-api-key') ?? req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (provided !== apiKey) {
    jsonRpcError(res, 401, null, -32001, 'Não autorizado: envie o header x-api-key (MCP_API_KEY).');
    return;
  }
  next();
}

function textResult(value: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

function errorResult(error: unknown): {
  content: Array<{ type: 'text'; text: string }>;
  isError: true;
} {
  const message = error instanceof Error ? error.message : 'Erro inesperado na ferramenta MCP.';
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }], isError: true };
}

export function createMcpServer(client: InternalApiClient): McpServer {
  const server = new McpServer({ name: 'central-on-avatar', version: '0.1.0' });

  server.registerTool(
    'generate_avatar',
    {
      description:
        'Gera um novo avatar ultra-realista a partir de uma descrição textual (FLUX). Retorna o ID do job e a URL da imagem quando concluído. Use quando o usuário pede para criar/gerar um novo avatar ou personagem.',
      inputSchema: {
        prompt: z.string().min(1).describe('Descrição textual do avatar (aparência, papel, ambiente).'),
        reference_image: z
          .string()
          .optional()
          .describe('URL http(s) ou data URI de imagem de referência para manter a identidade.'),
        style: z
          .enum(['realistic', 'cinematic'])
          .optional()
          .describe('realistic = retrato fotográfico; cinematic = luz de cinema, moldura 16:9.'),
      },
    },
    async ({ prompt, reference_image, style }) => {
      try {
        return textResult(await generateAvatar({ prompt, reference_image, style }, client));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'animate_avatar_lipsync',
    {
      description:
        'Aplica sincronização labial (lip sync) a um avatar já salvo usando um arquivo de áudio. Retorna a URL do vídeo animado. Use depois de gerar/salvar o avatar e ter o áudio da fala.',
      inputSchema: {
        avatar_id: z.string().min(1).describe('ID do avatar salvo na biblioteca.'),
        audio_base64: z.string().min(1).describe('Áudio da fala em base64 (data URI ou cru).'),
        emotion: z.enum(['neutral', 'happy']).optional().describe('Emoção-alvo da expressão facial.'),
      },
    },
    async ({ avatar_id, audio_base64, emotion }) => {
      try {
        return textResult(await animateAvatarLipsync({ avatar_id, audio_base64, emotion }, client));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'read_product_label',
    {
      description:
        'Extrai texto de uma imagem de embalagem de remédio, receita ou rótulo via OCR. Retorna o texto estruturado e a confiança de cada trecho. Use quando o usuário envia/fotografa um produto ou documento.',
      inputSchema: {
        image_base64: z.string().min(1).describe('Imagem em base64 (data URI ou cru).'),
      },
    },
    async ({ image_base64 }) => {
      try {
        return textResult(await readProductLabel({ image_base64 }, client));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'save_generated_avatar',
    {
      description:
        'Salva um avatar gerado na biblioteca persistente do Estúdio. Retorna o ID do avatar salvo. Use para persistir o resultado de generate_avatar com nome e papel definidos.',
      inputSchema: {
        image_url: z.string().min(1).describe('URL ou data URI da imagem gerada.'),
        name: z.string().min(1).max(48).describe('Nome de exibição do avatar.'),
        metadata: z
          .record(z.unknown())
          .optional()
          .describe('Metadados opcionais: { role, description, instructions, traits[] }.'),
      },
    },
    async ({ image_url, name, metadata }) => {
      try {
        return textResult(
          await saveGeneratedAvatar(
            { image_url, name, metadata: metadata as never },
            client,
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_avatar_status',
    {
      description:
        'Consulta o status de um job assíncrono de geração ou animação pelo ID retornado na criação do job.',
      inputSchema: {
        job_id: z.string().min(1).describe('ID do job (generate_avatar / animate_avatar_lipsync).'),
      },
    },
    async ({ job_id }) => {
      try {
        return textResult(await getAvatarStatus({ job_id }, client));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerResource(
    'portrait_presets',
    'avatars://presets',
    {
      description:
        'Retratos calibrados disponíveis no Estúdio (kenji/clínico, íris/cobre, naia/noir) com variantes pixel-alinhadas.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            PORTRAIT_PRESETS.map((preset) => ({
              id: preset.id,
              label: preset.label,
              src: preset.src,
              description: preset.description,
              presentation: preset.presentation,
            })),
          ),
        },
      ],
    }),
  );

  return server;
}

export function createMcpApp(client: InternalApiClient = createInternalApiClient()): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      server: 'central-on-avatar-mcp',
      version: '0.1.0',
      requestId: randomUUID(),
      auth: process.env.MCP_API_KEY ? 'api-key' : 'disabled-dev',
      tools: TOOL_NAMES,
      internalApi: client.baseUrl,
    });
  });

  app.post('/mcp', requireApiKey, async (req, res) => {
    const server = createMcpServer(client);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('[mcp] erro ao tratar requisição:', error instanceof Error ? error.message : error);
      if (!res.headersSent) {
        jsonRpcError(res, 500, null, -32603, 'Erro interno do servidor MCP.');
      }
    }
  });

  app.all('/mcp', (_req, res) => {
    jsonRpcError(res, 405, null, -32000, 'Método não suportado: use POST /mcp (transporte stateless).');
  });

  return app;
}

async function main(): Promise<void> {
  const port = Number(process.env.MCP_PORT ?? '3002');
  const host = process.env.HOST ?? '0.0.0.0';
  if (!process.env.MCP_API_KEY) {
    console.warn(
      '[mcp] AVISO: MCP_API_KEY não definida — autenticação DESLIGADA (modo dev). Defina MCP_API_KEY antes de expor o servidor.',
    );
  }
  const app = createMcpApp();
  app.listen(port, host, () => {
    console.log(`[mcp] Central ON Avatar MCP em http://${host}:${port}/mcp (auth=${process.env.MCP_API_KEY ? 'api-key' : 'desligada-dev'})`);
  });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  void main();
}

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../server/src/config';
import {
  listRenderers,
  pipelineOverview,
  rendererOverview,
  rendererRuntime,
  resolveRenderer,
} from '../server/src/renderers';

type MutableRendererConfig = { id: string; remoteUrl: string };
const rendererConfig = config.renderer as unknown as MutableRendererConfig;
let original: MutableRendererConfig;

beforeAll(() => {
  original = { ...rendererConfig };
});

afterAll(() => {
  Object.assign(rendererConfig, original);
});

function select(id: string, remoteUrl = ''): void {
  rendererConfig.id = id;
  rendererConfig.remoteUrl = remoteUrl;
}

describe('registro de renderizadores', () => {
  it('expõe os três backends com ids únicos', () => {
    const renderers = listRenderers();
    expect(renderers.map((item) => item.id)).toEqual(['client-warp', 'mock', 'remote']);
    expect(new Set(renderers.map((item) => item.id)).size).toBe(renderers.length);
  });

  it('marca o renderizador de cliente e o mock como conectados', () => {
    select('client-warp');
    const client = resolveRenderer('client-warp');
    const mock = resolveRenderer('mock');
    expect(client?.connected).toBe(true);
    expect(client?.executes).toBe('browser');
    expect(client?.capabilities.lipSync).toBe(true);
    expect(mock?.connected).toBe(true);
    expect(mock?.capabilities.lipSync).toBe(false);
  });

  it('recusa o renderizador remoto sem URL, com motivo explícito', () => {
    const remote = resolveRenderer('remote');
    expect(remote?.connected).toBe(false);
    expect(remote?.reason).toContain('AVATAR_RENDERER_URL');
    expect(remote?.executes).toBe('external');
  });

  it('devolve null para id desconhecido', () => {
    expect(resolveRenderer('wav2lip-local')).toBeNull();
    expect(resolveRenderer('')).toBeNull();
  });

  it('nenhum backend diz que faz streaming quando não faz', () => {
    for (const renderer of listRenderers()) {
      expect(renderer.capabilities.streaming).toBe(false);
      expect(renderer.capabilities.transport).toBe('http');
    }
  });
});

describe('resolução do renderizador ativo', () => {
  it('usa o retrato no cliente por padrão', () => {
    select('client-warp');
    const overview = rendererOverview();
    expect(overview.requested).toBe('client-warp');
    expect(overview.effective).toBe('client-warp');
    expect(rendererRuntime().connected).toBe(true);
  });

  it('não cai em silêncio quando o remoto é pedido sem configuração', () => {
    select('remote', '');
    const overview = rendererOverview();
    expect(overview.requested).toBe('remote');
    expect(overview.effective).toBe('client-warp');
    expect(overview.detail).toContain('AVATAR_RENDERER_URL');
    const runtime = rendererRuntime();
    expect(runtime.requested).toBe('remote');
    expect(runtime.effective).toBe('client-warp');
    expect(runtime.connected).toBe(true);
  });

  it('ativa o remoto quando a URL está configurada', () => {
    select('remote', 'http://127.0.0.1:9999');
    const overview = rendererOverview();
    expect(overview.effective).toBe('remote');
    expect(rendererRuntime().connected).toBe(true);
  });

  it('avisa e usa o mock quando o id configurado não existe', () => {
    select('modelo-inventado');
    const overview = rendererOverview();
    expect(overview.effective).toBe('mock');
    expect(overview.detail).toContain('modelo-inventado');
  });
});

describe('descritor do pipeline', () => {
  it('descreve os cinco estágios na ordem do pipeline de referência', () => {
    select('client-warp');
    const pipeline = pipelineOverview();
    expect(pipeline.stages.map((stage) => stage.id)).toEqual(['stt', 'llm', 'tts', 'render', 'transport']);
    for (const stage of pipeline.stages) {
      expect(stage.implementation.length).toBeGreaterThan(0);
      expect(stage.detail.length).toBeGreaterThan(0);
    }
  });

  it('reflete o renderizador efetivo no estágio de renderização', () => {
    select('mock');
    const withMock = pipelineOverview().stages.find((stage) => stage.id === 'render');
    expect(withMock?.implementation).toContain('Mock');

    select('client-warp');
    const withClient = pipelineOverview().stages.find((stage) => stage.id === 'render');
    expect(withClient?.implementation).toContain('GPU do cliente');
    expect(withClient?.owner).toBe('browser');
    expect(withClient?.status).toBe('implemented');
  });

  it('declara a interrupção implementada e os eventos pendentes como pendentes', () => {
    const pipeline = pipelineOverview();
    expect(pipeline.interruption).toContain('Barge-in');
    expect(pipeline.events.some((event) => event.startsWith('transcript') && event.includes('implementado'))).toBe(true);
    expect(pipeline.events.some((event) => event.startsWith('llm') && event.includes('pendente'))).toBe(true);
  });
});

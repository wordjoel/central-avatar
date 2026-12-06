import type {
  PipelineOverview,
  RendererOverview,
  RendererStatus,
  RuntimeInfo,
} from '../../shared/types';
import { RENDER_PROFILES } from '../../shared/render-profiles';
import { config } from './config';

/**
 * Registro de renderizadores de avatar.
 *
 * Mesma fronteira adotada pelo OpenTalking (Apache-2.0): o pipeline não conhece modelos,
 * só um identificador de renderizador com regras de disponibilidade explícitas. Nenhum
 * modelo é empacotado aqui e nada é simulado: o que não está configurado aparece com
 * `connected: false` e um motivo.
 */
type RendererDefinition = Omit<RendererStatus, 'connected' | 'reason'>;

const DEFINITIONS: RendererDefinition[] = [
  {
    id: 'client-warp',
    label: 'Retrato na GPU do cliente',
    backend: 'client',
    executes: 'browser',
    capabilities: { lipSync: true, blink: true, streaming: false, transport: 'http' },
    notes:
      'Morph entre retrato e variantes alinhadas + warp de cabeça/lábios em WebGL. Sem inferência no servidor e sem GPU dedicada.',
  },
  {
    id: 'mock',
    label: 'Mock (validação de sessão)',
    backend: 'mock',
    executes: 'server',
    capabilities: { lipSync: false, blink: false, streaming: false, transport: 'http' },
    notes:
      'Placeholder de CI/validação, como o backend `mock` do OpenTalking: não gera vídeo e não anima o palco.',
  },
  {
    id: 'remote',
    label: 'Serviço externo de reencenação (Wav2Lip/MuseTalk/LivePortrait-like)',
    backend: 'remote',
    executes: 'external',
    capabilities: { lipSync: true, blink: true, streaming: false, transport: 'http' },
    notes:
      'Exige um serviço com GPU própria, fora deste repositório. O contrato que a plataforma espera está em docs/RENDERER-ADAPTERS.md; nenhum endpoint é presumido.',
  },
];

function isRemoteConfigured(): boolean {
  return config.renderer.remoteUrl !== '';
}

function toStatus(definition: RendererDefinition): RendererStatus {
  if (definition.backend === 'remote' && !isRemoteConfigured()) {
    return {
      ...definition,
      connected: false,
      reason: 'AVATAR_RENDERER_URL não definido',
    };
  }
  return { ...definition, connected: true, reason: null };
}

export function listRenderers(): RendererStatus[] {
  return DEFINITIONS.map(toStatus);
}

export function resolveRenderer(id: string): RendererStatus | null {
  const definition = DEFINITIONS.find((item) => item.id === id);
  return definition ? toStatus(definition) : null;
}

/**
 * Resolve o renderizador pedido por ambiente.
 * Diferente de um fallback silencioso: quando o pedido não pode ser atendido, o motivo
 * vai junto na resposta e a interface mostra qual renderizador está realmente ativo.
 */
export function rendererOverview(): RendererOverview {
  const requested = config.renderer.id;
  const renderers = listRenderers();
  const requestedStatus = renderers.find((item) => item.id === requested) ?? null;

  if (!requestedStatus) {
    return {
      requested,
      effective: 'mock',
      renderers,
      profiles: RENDER_PROFILES,
      detail: `AVATAR_RENDERER="${requested}" não é um renderizador conhecido. Usando o mock até que um id válido seja configurado.`,
    };
  }

  if (!requestedStatus.connected) {
    return {
      requested,
      effective: 'client-warp',
      renderers,
      profiles: RENDER_PROFILES,
      detail: `${requestedStatus.label} não está disponível (${requestedStatus.reason}). O palco segue com o retrato na GPU do cliente.`,
    };
  }

  return {
    requested,
    effective: requestedStatus.id,
    renderers,
    profiles: RENDER_PROFILES,
    detail:
      requestedStatus.id === 'client-warp'
        ? 'Renderização no navegador, sem custo de GPU no servidor.'
        : `Renderizador ativo: ${requestedStatus.label}.`,
  };
}

export function rendererRuntime(): RuntimeInfo['renderer'] {
  const overview = rendererOverview();
  const active = overview.renderers.find((item) => item.id === overview.effective);
  return {
    requested: overview.requested,
    effective: overview.effective,
    connected: Boolean(active?.connected),
    detail: overview.detail,
  };
}

/** Pipeline real deste MVP, estágio por estágio. */
export function pipelineOverview(): PipelineOverview {
  const overview = rendererOverview();
  const renderer = overview.renderers.find((item) => item.id === overview.effective);
  const hermesConfigured = config.hermes.baseUrl !== '' && config.hermes.mode !== 'local';

  return {
    stages: [
      {
        id: 'stt',
        label: 'Reconhecimento de fala',
        owner: 'browser',
        implementation: 'Web Speech API (Chromium, pt-BR)',
        status: 'implemented',
        detail: 'Transcrição parcial e final no navegador; nenhuma chave de API no cliente.',
      },
      {
        id: 'llm',
        label: 'Modelo de linguagem',
        owner: 'server',
        implementation: hermesConfigured
          ? `hermes (HTTP ${config.hermes.chatPath})`
          : 'local-fallback (Hermes não configurado)',
        status: 'implemented',
        detail: hermesConfigured
          ? 'Adapter HTTP do Hermes; a interface mostra o modo real que respondeu.'
          : 'HERMES_BASE_URL ausente: o respondedor local determinístico atende, e a interface marca “modo local”.',
      },
      {
        id: 'tts',
        label: 'Síntese de voz',
        owner: 'browser',
        implementation: 'Web Speech API (vozes do dispositivo)',
        status: 'implemented',
        detail: 'Os eventos `boundary` reancoram a linha do tempo dos visemas.',
      },
      {
        id: 'render',
        label: 'Renderização do avatar',
        owner: renderer?.executes === 'browser' ? 'browser' : 'server',
        implementation: renderer?.label ?? overview.effective,
        status: renderer?.connected ? 'implemented' : 'pending',
        detail: renderer?.notes ?? 'Renderizador não resolvido.',
      },
      {
        id: 'transport',
        label: 'Transporte',
        owner: 'browser',
        implementation: 'HTTP (requisição/resposta)',
        status: 'pending',
        detail: 'SSE para tokens e WebRTC para áudio/vídeo são a próxima etapa; hoje a resposta chega completa.',
      },
    ],
    events: [
      'transcript — implementado (texto do reconhecimento e legenda da sala)',
      'error — implementado (HTTP 4xx/5xx com código e mensagem)',
      'llm — pendente (sem streaming de tokens)',
      'tts — pendente (sem marcadores de ciclo de vida no servidor)',
      'frame — não aplicável enquanto o rendering é no cliente',
    ],
    interruption:
      'Barge-in implementado no cliente: corta a síntese, zera os visemas e devolve o palco a Aguardando em menos de 800 ms.',
    detail:
      'Mesma separação de estágios do pipeline de referência (STT → LLM → TTS → render → transporte), com STT/TTS no navegador nesta etapa.',
  };
}

import { animateAvatarLipsync } from '../../mcp/tools/animation';
import { saveGeneratedAvatar } from '../../mcp/tools/avatar';
import { generateAvatar } from '../../mcp/tools/generation';
import type { InternalApiClient } from '../../mcp/tools/client';
import type { TtsProvider } from '../../services/tts/src/ttsClient';
import { ContextManager } from '../memory/context_manager';
import { planCommand, type PlanStep } from './planner';

/**
 * Orquestrador ReAct (Reason + Act) da Fase 4.
 *
 * Reason: o planner traduz o comando natural em uma sequência de ferramentas
 * e cada passo emite seu raciocínio ("preciso de um avatar…", "vou
 * sintetizar a voz…"). Act: executa as ferramentas na ordem via API interna
 * (mesmos handlers expostos no MCP) + TTS, encadeando os resultados
 * (imagem → avatar_id → áudio → vídeo). Os eventos são emitidos para quem
 * chamou (SSE na rota /api/agents/orchestrate) ver o "pensamento" ao vivo.
 */
export type OrchestrateEvent =
  | { type: 'reasoning'; message: string }
  | { type: 'step'; tool: string; status: 'started' | 'completed' | 'failed'; message: string }
  | { type: 'result'; data: OrchestrateResult }
  | { type: 'error'; message: string };

export interface OrchestrateResult {
  avatarId?: string;
  imageUrl?: string;
  videoUrl?: string;
  speech?: string;
  steps: string[];
  sessionId: string;
}

export interface OrchestratorTools {
  generateAvatar: typeof generateAvatar;
  saveGeneratedAvatar: typeof saveGeneratedAvatar;
  animateAvatarLipsync: typeof animateAvatarLipsync;
}

export interface OrchestratorDeps {
  client: InternalApiClient;
  tts: TtsProvider;
  memory: ContextManager;
  tools?: Partial<OrchestratorTools>;
  pollTimeoutMs?: number;
}

const STEP_LABELS: Record<string, string> = {
  generate_avatar: 'Gerando imagem do avatar…',
  save_generated_avatar: 'Salvando na biblioteca…',
  tts: 'Sintetizando a voz (TTS)…',
  animate_avatar_lipsync: 'Aplicando lip sync…',
  read_product_label: 'Lendo imagem (OCR)…',
};

export async function orchestrateCommand(
  command: string,
  deps: OrchestratorDeps,
  emit: (event: OrchestrateEvent) => void,
  options: { sessionId?: string } = {},
): Promise<OrchestrateResult> {
  const sessionId = options.sessionId?.trim() || 'default';
  const tools: OrchestratorTools = {
    generateAvatar,
    saveGeneratedAvatar,
    animateAvatarLipsync,
    ...deps.tools,
  };
  const last = deps.memory.last(sessionId);
  const steps = planCommand(command, { lastAvatarId: last?.avatarId });
  emit({
    type: 'reasoning',
    message: `Plano (${steps.length} passos): ${steps.map((step) => step.tool).join(' → ')}.`,
  });

  const result: OrchestrateResult = { steps: steps.map((step) => step.tool), sessionId };
  let generatedImageUrl: string | undefined;
  let audioBase64: string | undefined;

  for (const step of steps) {
    emit({ type: 'reasoning', message: step.reason });
    emit({
      type: 'step',
      tool: step.tool,
      status: 'started',
      message: STEP_LABELS[step.tool] ?? `Executando ${step.tool}…`,
    });
    try {
      await executeStep(step, {
        tools,
        client: deps.client,
        tts: deps.tts,
        pollTimeoutMs: deps.pollTimeoutMs,
        state: {
          get imageUrl() {
            return generatedImageUrl;
          },
          set imageUrl(value: string | undefined) {
            generatedImageUrl = value;
          },
          get audioBase64() {
            return audioBase64;
          },
          set audioBase64(value: string | undefined) {
            audioBase64 = value;
          },
          result,
        },
      });
      emit({ type: 'step', tool: step.tool, status: 'completed', message: `${step.tool} concluído.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : `Falha em ${step.tool}.`;
      emit({ type: 'step', tool: step.tool, status: 'failed', message });
      throw error;
    }
  }

  if (result.avatarId) {
    deps.memory.remember(sessionId, {
      command,
      avatarId: result.avatarId,
      imageUrl: result.imageUrl,
      videoUrl: result.videoUrl,
      speech: result.speech,
    });
  }
  emit({ type: 'result', data: result });
  return result;
}

interface StepState {
  imageUrl?: string;
  audioBase64?: string;
  result: OrchestrateResult;
}

async function executeStep(
  step: PlanStep,
  ctx: {
    tools: OrchestratorTools;
    client: InternalApiClient;
    tts: TtsProvider;
    pollTimeoutMs?: number;
    state: StepState;
  },
): Promise<void> {
  const poll = { timeoutMs: ctx.pollTimeoutMs ?? 300_000, intervalMs: 2_000 };
  switch (step.tool) {
    case 'generate_avatar': {
      const generated = await ctx.tools.generateAvatar(
        {
          prompt: String(step.params.prompt ?? ''),
          style: step.params.style === 'cinematic' ? 'cinematic' : 'realistic',
        },
        ctx.client,
        poll,
      );
      ctx.state.imageUrl = generated.image_url;
      ctx.state.result.imageUrl = generated.image_url;
      return;
    }
    case 'save_generated_avatar': {
      const reuseAvatarId = typeof step.params.reuseAvatarId === 'string' ? step.params.reuseAvatarId : undefined;
      if (reuseAvatarId) {
        ctx.state.result.avatarId = reuseAvatarId;
        return;
      }
      if (!ctx.state.imageUrl) {
        throw new Error('Nada para salvar: a geração não retornou imagem.');
      }
      const saved = await ctx.tools.saveGeneratedAvatar(
        {
          image_url: ctx.state.imageUrl,
          name: String(step.params.name ?? 'Avatar gerado'),
          metadata: (step.params.metadata ?? {}) as never,
        },
        ctx.client,
      );
      ctx.state.result.avatarId = saved.avatar_id;
      return;
    }
    case 'tts': {
      const speech = String(step.params.text ?? '');
      const synthesized = await ctx.tts.synthesize({ text: speech });
      ctx.state.audioBase64 = synthesized.audioBase64;
      ctx.state.result.speech = speech;
      return;
    }
    case 'animate_avatar_lipsync': {
      if (!ctx.state.result.avatarId) {
        throw new Error('Sem avatar_id salvo: gere e salve o avatar antes de animar.');
      }
      if (!ctx.state.audioBase64) {
        throw new Error('Sem áudio sintetizado: execute o passo de TTS antes do lip sync.');
      }
      const animated = await ctx.tools.animateAvatarLipsync(
        {
          avatar_id: ctx.state.result.avatarId,
          audio_base64: ctx.state.audioBase64,
          emotion: step.params.emotion === 'happy' ? 'happy' : 'neutral',
        },
        ctx.client,
        poll,
      );
      ctx.state.result.videoUrl = animated.video_url;
      return;
    }
    default:
      throw new Error(`Ferramenta não suportada pelo orquestrador: ${step.tool}`);
  }
}

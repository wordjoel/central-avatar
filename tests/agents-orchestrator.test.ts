/**
 * Fase 4 — orquestrador ReAct com ferramentas stubadas e TTS mock:
 * verifica a ordem de execução, o encadeamento de resultados, o stream de
 * eventos, a memória entre turnos e a propagação de falha.
 */
import { describe, expect, it, vi } from 'vitest';
import { ContextManager } from '../agents/memory/context_manager';
import { orchestrateCommand, type OrchestrateEvent, type OrchestratorDeps } from '../agents/orchestrator/index';
import { createInternalApiClient } from '../mcp/tools/client';
import { MockTtsProvider } from '../services/tts/src/ttsClient';

function makeDeps(overrides: Partial<OrchestratorDeps['tools']> = {}) {
  const calls: string[] = [];
  const tools: OrchestratorDeps['tools'] = {
    generateAvatar: async (input) => {
      calls.push('generate');
      return { job_id: 'job-gen-1', image_url: 'data:image/png;base64,AAA', prompt: input.prompt };
    },
    saveGeneratedAvatar: async (input) => {
      calls.push('save');
      expect(input.image_url).toBe('data:image/png;base64,AAA');
      return { avatar_id: 'av-42', name: input.name };
    },
    animateAvatarLipsync: async (input) => {
      calls.push('animate');
      expect(input.avatar_id).toBe('av-42');
      expect(input.audio_base64).toContain('data:audio/wav');
      return { job_id: 'job-anim-1', video_url: 'data:video/webm;base64,BBB', avatar_id: input.avatar_id, emotion: input.emotion ?? 'neutral' };
    },
    ...overrides,
  };
  const deps: OrchestratorDeps = {
    client: createInternalApiClient('http://fake.internal/api'),
    tts: new MockTtsProvider(),
    memory: new ContextManager(),
    tools,
    pollTimeoutMs: 5_000,
  };
  return { deps, calls };
}

const PHARMACY_COMMAND =
  "Crie uma concierge de farmácia de 30 anos, cabelos castanhos, e faça-a dizer 'Bem-vindo à Farmácia Central'.";

describe('orquestrador (ReAct)', () => {
  it('executa gerar → salvar → TTS → animar e devolve avatar criado + vídeo', async () => {
    const { deps, calls } = makeDeps();
    const events: OrchestrateEvent[] = [];
    const result = await orchestrateCommand(PHARMACY_COMMAND, deps, (event) => events.push(event), {
      sessionId: 's1',
    });

    expect(calls).toEqual(['generate', 'save', 'animate']);
    expect(result.avatarId).toBe('av-42');
    expect(result.imageUrl).toBe('data:image/png;base64,AAA');
    expect(result.videoUrl).toBe('data:video/webm;base64,BBB');
    expect(result.speech).toBe('Bem-vindo à Farmácia Central');

    const reasoning = events.filter((event) => event.type === 'reasoning');
    expect(reasoning.length).toBeGreaterThanOrEqual(2);
    expect(events.some((event) => event.type === 'result')).toBe(true);
    expect(events.some((event) => event.type === 'step' && event.tool === 'tts' && event.status === 'completed')).toBe(true);

    const last = deps.memory.last('s1');
    expect(last?.avatarId).toBe('av-42');
    expect(last?.videoUrl).toContain('data:video/webm');
  });

  it('segundo turno reutiliza o avatar da memória sem gerar de novo', async () => {
    const { deps, calls } = makeDeps();
    await orchestrateCommand(PHARMACY_COMMAND, deps, () => undefined, { sessionId: 's1' });
    calls.length = 0;

    const result = await orchestrateCommand(
      "Faça-a dizer 'Sua receita está pronta para retirada.'",
      deps,
      () => undefined,
      { sessionId: 's1' },
    );
    expect(calls).toEqual(['animate']);
    expect(result.avatarId).toBe('av-42');
    expect(result.speech).toBe('Sua receita está pronta para retirada.');
  });

  it('falha na geração interrompe o fluxo e emite passo failed', async () => {
    const generateAvatar = vi.fn(async () => {
      throw new Error('Provedor de geração não configurado (teste).');
    });
    const animateAvatarLipsync = vi.fn(async () => {
      throw new Error('não deveria ser chamado');
    });
    const { deps } = makeDeps({ generateAvatar, animateAvatarLipsync });
    const events: OrchestrateEvent[] = [];

    await expect(
      orchestrateCommand(PHARMACY_COMMAND, deps, (event) => events.push(event), { sessionId: 's-fail' }),
    ).rejects.toThrow('não configurado');
    expect(animateAvatarLipsync).not.toHaveBeenCalled();
    expect(
      events.some((event) => event.type === 'step' && event.tool === 'generate_avatar' && event.status === 'failed'),
    ).toBe(true);
    expect(deps.memory.last('s-fail')).toBeUndefined();
  });
});

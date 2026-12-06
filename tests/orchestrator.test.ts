import { describe, expect, it } from 'vitest';
import { createDefaultAvatar } from '../server/src/avatar-schema';
import { detectIntent, LocalOrchestrator } from '../server/src/orchestrator/local';
import { extractReply, HermesError } from '../server/src/orchestrator/hermes';
import type { OrchestratorInput } from '../server/src/orchestrator/types';

function input(overrides: Partial<OrchestratorInput> = {}): OrchestratorInput {
  const avatar = createDefaultAvatar({ name: 'Aurora', personality: { role: 'Recepcionista', tone: 'acolhedor', instructions: '', expressivity: 0.6 } });
  return {
    message: 'olá',
    avatar,
    language: 'pt-BR',
    history: [{ role: 'user', content: 'olá', at: new Date().toISOString() }],
    systemPrompt: 'Você é Aurora.',
    facts: [],
    sessionId: 'sessao-1',
    ...overrides,
  };
}

describe('detecção de intenção (pt-BR)', () => {
  it('classifica saudações, dúvidas e pedidos de ajuda', () => {
    expect(detectIntent('Oi, tudo bem?')).toBe('greeting');
    expect(detectIntent('Bom dia!')).toBe('greeting');
    expect(detectIntent('Qual é o meu nome?')).toBe('name');
    expect(detectIntent('Que horas são agora?')).toBe('time');
    expect(detectIntent('Quanto é 12 + 30?')).toBe('math');
    expect(detectIntent('O que você pode fazer?')).toBe('help');
    expect(detectIntent('Quem é você?')).toBe('intro');
    expect(detectIntent('Preciso de ajuda com o projeto')).toBe('help');
  });
});

describe('LocalOrchestrator (contingência)', () => {
  const orchestrator = new LocalOrchestrator();

  it('se identifica como modo local, sem fingir ser o Hermes', () => {
    const status = orchestrator.describe();
    expect(status.mode).toBe('local-fallback');
    expect(status.hermesConfigured).toBe(false);
    expect(status.detail).toContain('não');
  });

  it('cumprimenta usando o nome do avatar', async () => {
    const result = await orchestrator.respond(input({ message: 'oi' }));
    expect(result.reply).toContain('Aurora');
    expect(result.emotion).toBe('happy');
  });

  it('calcula expressões usando a ferramenta calculate', async () => {
    const result = await orchestrator.respond(input({ message: 'quanto é 12 + 30?' }));
    expect(result.toolCalls.some((call) => call.name === 'calculate')).toBe(true);
    expect(result.reply).toContain('42');
  });

  it('consulta a hora com a ferramenta current_time', async () => {
    const result = await orchestrator.respond(input({ message: 'que horas são?' }));
    expect(result.toolCalls[0]?.name).toBe('current_time');
    expect(result.reply.length).toBeGreaterThan(10);
  });

  it('recupera o nome do usuário a partir dos fatos da memória', async () => {
    const result = await orchestrator.respond(
      input({ message: 'qual é o meu nome?', facts: ['O nome do usuário é Marina.'] }),
    );
    expect(result.reply).toContain('Marina');
    expect(result.emotion).toBe('happy');
  });

  it('responde em inglês quando o avatar está configurado assim', async () => {
    const base = input();
    const result = await orchestrator.respond({
      ...base,
      message: 'hello',
      language: 'en-US',
      avatar: { ...base.avatar, voice: { ...base.avatar.voice, language: 'en-US' } },
    });
    expect(result.reply.toLowerCase()).toContain('hello');
  });
});

describe('extractReply (adaptador Hermes)', () => {
  it('aceita o contrato principal { reply }', () => {
    expect(extractReply({ reply: 'Olá do Hermes', emotion: 'happy' })).toEqual({
      reply: 'Olá do Hermes',
      emotion: 'happy',
    });
  });

  it('aceita variações documentadas', () => {
    expect(extractReply({ content: 'a' }).reply).toBe('a');
    expect(extractReply({ output_text: 'b' }).reply).toBe('b');
    expect(extractReply({ message: { content: 'c' } }).reply).toBe('c');
    expect(extractReply({ choices: [{ message: { content: 'd' } }] }).reply).toBe('d');
    expect(extractReply('texto puro').reply).toBe('texto puro');
  });

  it('ignora emoção inválida', () => {
    expect(extractReply({ reply: 'oi', emotion: 'furioso' }).emotion).toBeNull();
  });

  it('falha de forma explícita quando não há texto reconhecível', () => {
    expect(() => extractReply({})).toThrow(HermesError);
    expect(() => extractReply(null)).toThrow(HermesError);
  });
});

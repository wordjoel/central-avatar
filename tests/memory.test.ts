import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../shared/types';
import { createDefaultAvatar } from '../server/src/avatar-schema';
import { buildContext, extractFacts, systemPromptFor } from '../server/src/memory';

function message(role: ChatMessage['role'], content: string): ChatMessage {
  return { role, content, at: new Date().toISOString() };
}

describe('memória de conversa', () => {
  it('extrai fatos declarados pelo usuário', () => {
    const facts = extractFacts([
      message('user', 'Oi, meu nome é Marina e trabalho com dados de saúde.'),
      message('user', 'Pode me chamar de Mari.'),
      message('assistant', 'Prazer, Marina.'),
    ]);
    expect(facts.join(' ')).toContain('Marina');
    expect(facts.join(' ')).toContain('dados de saúde');
  });

  it('não inventa fatos sem declaração explícita', () => {
    expect(extractFacts([message('user', 'Qual é a previsão do tempo?')])).toEqual([]);
  });

  it('limita o contexto mantendo as mensagens mais recentes', () => {
    const conversation = {
      messages: [
        message('user', 'a'.repeat(300)),
        message('assistant', 'b'.repeat(300)),
        message('user', 'pergunta recente'),
        message('assistant', 'resposta recente'),
      ],
    };
    const context = buildContext(conversation, createDefaultAvatar(), 400);
    expect(context.messages.length).toBeLessThan(4);
    expect(context.messages[context.messages.length - 1].content).toBe('resposta recente');
    expect(context.messages.some((item) => item.content === 'a'.repeat(300))).toBe(false);
  });

  it('inclui papel, tom, idioma e memória no prompt de sistema', () => {
    const avatar = createDefaultAvatar({ name: 'Heitor', personality: { role: 'Consultor', tone: 'profissional', instructions: 'Seja objetivo.', expressivity: 0.4 } });
    const prompt = systemPromptFor(avatar, ['O nome do usuário é Marina.']);
    expect(prompt).toContain('Heitor');
    expect(prompt).toContain('Consultor');
    expect(prompt).toContain('profissional');
    expect(prompt).toContain('português brasileiro');
    expect(prompt).toContain('Marina');
    expect(prompt).toContain('Seja objetivo.');
  });
});

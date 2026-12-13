/**
 * Fase 4 — planner do orquestrador: sequência de ferramentas correta para
 * cada formato de comando (função pura, sem rede nem provedores).
 */
import { describe, expect, it } from 'vitest';
import { extractSpeech, extractTraits, planCommand } from '../agents/orchestrator/planner';
import { pickEmotion } from '../agents/specialists/animator';
import { buildGenerationPrompt } from '../agents/specialists/character_generator';
import { analyzeOcr } from '../agents/specialists/vision_analyst';

const toolsOf = (command: string, context = {}) => planCommand(command, context).map((step) => step.tool);

describe('planner — sequência de ferramentas', () => {
  it('comando completo (criar + falar): gera → salva → TTS → anima', () => {
    const command =
      "Crie uma concierge de farmácia de 30 anos, cabelos castanhos, e faça-a dizer 'Bem-vindo à Farmácia Central'.";
    expect(toolsOf(command)).toEqual([
      'generate_avatar',
      'save_generated_avatar',
      'tts',
      'animate_avatar_lipsync',
    ]);
    const steps = planCommand(command);
    const generate = steps.find((step) => step.tool === 'generate_avatar');
    const prompt = String(generate?.params.prompt ?? '');
    expect(prompt).toContain('30-year-old');
    expect(prompt).toContain('pharmacy concierge');
    expect(prompt).toContain('brown hair');
    const tts = steps.find((step) => step.tool === 'tts');
    expect(tts?.params.text).toBe('Bem-vindo à Farmácia Central');
    const animate = steps.find((step) => step.tool === 'animate_avatar_lipsync');
    expect(animate?.params.emotion).toBe('happy');
    const save = steps.find((step) => step.tool === 'save_generated_avatar');
    expect(String(save?.params.name ?? '').length).toBeGreaterThan(0);
  });

  it('sem fala: apenas gera e salva', () => {
    expect(toolsOf('Crie um médico de 45 anos de jaleco')).toEqual([
      'generate_avatar',
      'save_generated_avatar',
    ]);
  });

  it('sem criação e com avatar na memória: reutiliza em vez de gerar', () => {
    const steps = planCommand("Faça-a dizer 'Olá, sua receita está pronta.'", { lastAvatarId: 'av-1' });
    expect(steps.map((step) => step.tool)).toEqual([
      'save_generated_avatar',
      'tts',
      'animate_avatar_lipsync',
    ]);
    expect(steps[0].params.reuseAvatarId).toBe('av-1');
  });
});

describe('planner — extração', () => {
  it('extrai fala entre aspas duplas e após "diga:"', () => {
    expect(extractSpeech('Crie um avatar e faça-o dizer "Bom dia!"')).toBe('Bom dia!');
    expect(extractSpeech('Crie um avatar e diga: sua consulta é amanhã')).toBe('sua consulta é amanhã');
    expect(extractSpeech('Crie um avatar de olhos verdes')).toBeNull();
  });

  it('extrai idade, papel e aparência para o prompt de geração', () => {
    const traits = extractTraits('Uma enfermeira de 41 anos, cabelos cacheados, olhos verdes');
    expect(traits.age).toBe(41);
    expect(traits.roleEn).toBe('nurse');
    const prompt = buildGenerationPrompt(traits);
    expect(prompt).toContain('41-year-old');
    expect(prompt).toContain('nurse');
    expect(prompt).toContain('curly hair');
    expect(prompt).toContain('green eyes');
  });

  it('emoção: saudação é happy, frase operacional é neutral', () => {
    expect(pickEmotion('Bem-vindo à loja!')).toBe('happy');
    expect(pickEmotion('Sua consulta está marcada para amanhã às 9h.')).toBe('neutral');
  });
});

describe('vision_analyst — interpretação de OCR', () => {
  it('identifica produto e dosagem somente a partir do texto lido', () => {
    const analysis = analyzeOcr([
      { text: 'Dipirona 500 mg', confidence: 0.94, bbox: [0, 0, 120, 30] },
      { text: '20 comprimidos', confidence: 0.88, bbox: [0, 40, 110, 30] },
    ]);
    expect(analysis.dosage).toBe('500 mg');
    expect(analysis.productHint).toContain('Dipirona');
    expect(analysis.promptSuggestion).toContain('Dipirona');
    expect(analysis.summary).toContain('20 comprimidos');
  });

  it('sem textos: resumo vazio e sugestão genérica honesta', () => {
    const analysis = analyzeOcr([]);
    expect(analysis.summary).toBe('');
    expect(analysis.productHint).toBeNull();
    expect(analysis.dosage).toBeNull();
  });
});

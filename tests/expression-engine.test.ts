import { describe, expect, it } from 'vitest';
import { blendWeights, evaluateExpression, resolveEmotion } from '../web/src/engines/ExpressionEngine';

describe('ExpressionEngine (Fase 2)', () => {
  it('aplica intensidade misturando a emoção alvo com neutral', () => {
    const weights = evaluateExpression({ emotion: 'happy', intensity: 0.8 });
    expect(weights.happy).toBeCloseTo(0.8);
    expect(weights.neutral).toBeCloseTo(0.2);
  });

  it('intensidade 0 equivale a neutro; 1 é a emoção plena', () => {
    expect(evaluateExpression({ emotion: 'sad', intensity: 0 }).neutral).toBe(1);
    const full = evaluateExpression({ emotion: 'surprise', intensity: 1 });
    expect(full.surprise).toBe(1);
    expect(full.neutral).toBe(0);
  });

  it('clampa intensidade fora de 0..1 e trata NaN como 0', () => {
    expect(evaluateExpression({ emotion: 'happy', intensity: 2 }).happy).toBe(1);
    expect(evaluateExpression({ emotion: 'happy', intensity: -1 }).happy).toBe(0);
    expect(evaluateExpression({ emotion: 'happy', intensity: Number.NaN }).happy).toBe(0);
  });

  it('resolve aliases PT/EN legados para o domínio Emotion', () => {
    expect(resolveEmotion('alegria')).toBe('happy');
    expect(resolveEmotion('Tristeza')).toBe('sad');
    expect(resolveEmotion('concentracao')).toBe('attention');
    expect(resolveEmotion('emoção-desconhecida')).toBe('neutral');
  });

  it('blendWeights interpola dois estados de expressão', () => {
    const a = evaluateExpression({ emotion: 'happy', intensity: 1 });
    const b = evaluateExpression({ emotion: 'sad', intensity: 1 });
    const mid = blendWeights(a, b, 0.5);
    expect(mid.happy).toBeCloseTo(0.5);
    expect(mid.sad).toBeCloseTo(0.5);
  });
});

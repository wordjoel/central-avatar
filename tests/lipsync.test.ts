import { describe, expect, it } from 'vitest';
import {
  buildVisemeTimeline,
  charToViseme,
  estimateSpeechDuration,
  LipSyncDriver,
} from '../web/src/voice/lipsync';

describe('mapeamento de visemas', () => {
  it('mapeia vogais e consoantes do português', () => {
    expect(charToViseme('a')).toBe('A');
    expect(charToViseme('ã')).toBe('A');
    expect(charToViseme('é')).toBe('E');
    expect(charToViseme('i')).toBe('I');
    expect(charToViseme('ô')).toBe('O');
    expect(charToViseme('u')).toBe('U');
    expect(charToViseme('m')).toBe('M');
    expect(charToViseme('b')).toBe('M');
    expect(charToViseme('f')).toBe('F');
    expect(charToViseme('v')).toBe('F');
    expect(charToViseme('l')).toBe('L');
    expect(charToViseme('r')).toBe('R');
    expect(charToViseme('s')).toBe('S');
  });

  it('retorna null para espaços e pontuação', () => {
    expect(charToViseme(' ')).toBeNull();
    expect(charToViseme('.')).toBeNull();
    expect(charToViseme('!')).toBeNull();
  });

  it('ignora maiúsculas', () => {
    expect(charToViseme('A')).toBe('A');
    expect(charToViseme('M')).toBe('M');
  });
});

describe('linha do tempo de visemas', () => {
  it('gera spans monotônicos e tempos por caractere', () => {
    const text = 'Olá, tudo bem?';
    const { spans, charTimes } = buildVisemeTimeline(text, 2000);

    expect(spans.length).toBeGreaterThan(0);
    expect(charTimes.length).toBe([...text].length + 1);
    for (let i = 1; i < spans.length; i += 1) {
      expect(spans[i].start).toBeGreaterThanOrEqual(spans[i - 1].end - 0.001);
    }
    expect(spans[spans.length - 1].end).toBeLessThanOrEqual(2000.0001);
  });

  it('estima duração proporcional ao texto e à velocidade', () => {
    const base = estimateSpeechDuration('Esta é uma frase de teste.', 1);
    const slow = estimateSpeechDuration('Esta é uma frase de teste.', 0.6);
    expect(base).toBeGreaterThan(800);
    expect(slow).toBeGreaterThan(base);
  });
});

describe('LipSyncDriver', () => {
  it('amostra visemas ao longo do tempo e volta ao repouso no fim', () => {
    const driver = new LipSyncDriver();
    const text = 'bom dia';
    driver.start(text, 1000, 0);

    const seen = new Set<string>();
    for (let now = 0; now < 1000; now += 10) {
      const sample = driver.sample(now);
      seen.add(sample.viseme);
      expect(sample.amount).toBeGreaterThanOrEqual(0);
      expect(sample.amount).toBeLessThanOrEqual(1);
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(seen.has('M')).toBe(true);

    const after = driver.sample(1200);
    expect(after).toEqual({ viseme: 'rest', amount: 0 });
    driver.stop();
    expect(driver.isActive).toBe(false);
  });

  it('reancora a linha do tempo nos eventos de boundary da síntese', () => {
    const driver = new LipSyncDriver();
    const text = 'palavra';
    driver.start(text, 4000, 0);

    // Sem boundary, em 500ms já avançou bastante na linha do tempo.
    driver.notifyBoundary(0, 500);
    const early = driver.sample(520);
    expect(early.amount).toBeGreaterThan(0);

    // Boundary no caractere 4 move o relógio para o início da palavra seguinte.
    driver.notifyBoundary(4, 2000);
    const atBoundary = driver.sample(2000);
    expect(atBoundary.amount).toBeGreaterThan(0);
    driver.stop();
  });
});

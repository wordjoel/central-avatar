import { describe, expect, it } from 'vitest';
import { normalizeAvatarInput } from '../server/src/avatar-schema';
import { runTool, safeEvaluate, toolSpecs } from '../server/src/tools/registry';

describe('avaliador aritmético seguro', () => {
  it('calcula expressões com precedência e parênteses', () => {
    expect(safeEvaluate('2 + 3 * 4')).toBe(14);
    expect(safeEvaluate('(2 + 3) * 4')).toBe(20);
    expect(safeEvaluate('10 / 4')).toBe(2.5);
    expect(safeEvaluate('-5 + 2')).toBe(-3);
    expect(safeEvaluate('1,5 + 2,5')).toBe(4);
  });

  it('rejeita entradas inválidas sem executar código', () => {
    expect(() => safeEvaluate('2 +')).toThrow();
    expect(() => safeEvaluate('process.exit(1)')).toThrow();
    expect(() => safeEvaluate('1 / 0')).toThrow();
    expect(() => safeEvaluate('(1 + 2')).toThrow();
  });
});

describe('registro de ferramentas', () => {
  it('expõe especificações para o Hermes', () => {
    const specs = toolSpecs();
    expect(specs.map((spec) => spec.name)).toContain('current_time');
    expect(specs.map((spec) => spec.name)).toContain('calculate');
    expect(specs.every((spec) => typeof spec.description === 'string')).toBe(true);
  });

  it('executa calculate e devolve registro auditável', async () => {
    const record = await runTool('calculate', { expression: '7 * 6' });
    expect(record.result).toContain('42');
    expect(record.name).toBe('calculate');
  });

  it('rejeita ferramenta desconhecida', async () => {
    await expect(runTool('rm_rf')).rejects.toThrow();
  });
});

describe('normalização de avatares', () => {
  it('limita valores numéricos e aceita payload parcial', () => {
    const avatar = normalizeAvatarInput({ name: '  Teste  ', appearance: { age: 200, skinTone: 'not-a-color' } });
    expect(avatar.name).toBe('Teste');
    expect(avatar.appearance.age).toBe(70);
    expect(avatar.appearance.skinTone).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('substitui enums inválidos pelos valores padrão', () => {
    const avatar = normalizeAvatarInput({ appearance: { faceShape: 'triangular', hair: { style: 'moicano' } } });
    expect(avatar.appearance.faceShape).toBe('oval');
    expect(avatar.appearance.hair.style).toBe('long');
  });

  it('preserva identidade ao atualizar um avatar existente', () => {
    const first = normalizeAvatarInput({ name: 'Original' });
    const updated = normalizeAvatarInput({ name: 'Renomeado' }, first);
    expect(updated.id).toBe(first.id);
    expect(updated.createdAt).toBe(first.createdAt);
    expect(updated.name).toBe('Renomeado');
  });
});

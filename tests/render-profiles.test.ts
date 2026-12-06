import { describe, expect, it } from 'vitest';
import { findRenderProfile, RENDER_PROFILES } from '../shared/render-profiles';
import { rendererOverview } from '../server/src/renderers';

describe('perfis de modelo de referência', () => {
  it('cobre as quatro famílias com ids únicos', () => {
    expect(RENDER_PROFILES.map((profile) => profile.id)).toEqual([
      'wav2lip',
      'musetalk',
      'liveportrait',
      'faster-liveportrait',
    ]);
    expect(new Set(RENDER_PROFILES.map((profile) => profile.id)).size).toBe(RENDER_PROFILES.length);
  });

  it('todo perfil aponta para o repositório oficial e declara limites', () => {
    for (const profile of RENDER_PROFILES) {
      expect(profile.docsUrl.startsWith('https://github.com/')).toBe(true);
      expect(profile.caveats.length).toBeGreaterThan(0);
      expect(profile.contributes.length).toBeGreaterThan(0);
      expect(profile.license.note.length).toBeGreaterThan(20);
      expect(profile.license.weights.length).toBeGreaterThan(0);
    }
  });

  it('registra o bloqueio comercial do Wav2Lip', () => {
    const wav2lip = findRenderProfile('wav2lip');
    expect(wav2lip?.license.commercial).toBe('blocked');
    expect(wav2lip?.license.name).toContain('restrito');
  });

  it('mantém a ressalva do MuseTalk: código MIT, dependências e dataset à parte', () => {
    const musetalk = findRenderProfile('musetalk');
    expect(musetalk?.license.commercial).toBe('conditional');
    expect(musetalk?.license.name).toContain('MIT');
    expect(musetalk?.license.note).toContain('HDTF');
  });

  it('mantém a ressalva do LivePortrait sobre o detector InsightFace', () => {
    const livePortrait = findRenderProfile('liveportrait');
    expect(livePortrait?.license.commercial).toBe('conditional');
    expect(livePortrait?.license.note).toContain('InsightFace');
    expect(livePortrait?.drivenBy).toContain('vídeo de direção');
  });

  it('separa lip sync de reencenação pelo tipo de sinal', () => {
    const lipSync = RENDER_PROFILES.filter((profile) => profile.family === 'lip-sync');
    expect(lipSync.map((profile) => profile.id)).toEqual(['wav2lip', 'musetalk']);
    for (const profile of lipSync) {
      expect(profile.drivenBy).toContain('áudio');
      expect(profile.chunk?.minMs).toBeGreaterThan(0);
    }
    const livePortrait = findRenderProfile('liveportrait');
    expect(livePortrait?.chunk).toBeNull();
  });

  it('nenhum perfil se declara integrado', () => {
    for (const profile of RENDER_PROFILES) {
      expect(profile.integrated).toBe(false);
    }
  });

  it('devolve null para id desconhecido', () => {
    expect(findRenderProfile('sadtalker')).toBeNull();
    expect(findRenderProfile('')).toBeNull();
  });
});

describe('perfis na visão de renderizadores', () => {
  it('a API expõe os perfis junto do registro, sem transformá-los em backends', () => {
    const overview = rendererOverview();
    expect(overview.profiles).toHaveLength(4);
    expect(overview.renderers.map((item) => item.id)).toEqual(['client-warp', 'mock', 'remote']);
    expect(overview.renderers.some((item) => item.id === 'wav2lip')).toBe(false);
  });

  it('o perfil aparece em todas as resoluções, inclusive quando o pedido é inválido', () => {
    expect(rendererOverview().profiles.length).toBe(RENDER_PROFILES.length);
  });
});

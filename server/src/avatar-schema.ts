import { findPortraitPreset } from '../../shared/portraits';
import type {
  Accessory,
  AvatarConfig,
  ClothingStyle,
  FaceShape,
  HairStyle,
  LanguageCode,
  PersonalityTone,
  PortraitRef,
  Presentation,
} from '../../shared/types';

const PRESENTATIONS: Presentation[] = ['feminine', 'masculine', 'neutral'];
const FACE_SHAPES: FaceShape[] = ['oval', 'round', 'square', 'heart', 'long'];
const HAIR_STYLES: HairStyle[] = ['short', 'medium', 'long', 'bun', 'curly', 'bald'];
const CLOTHING: ClothingStyle[] = ['casual', 'formal', 'lab', 'sport'];
const ACCESSORIES: Accessory[] = ['none', 'glasses', 'earrings', 'glasses-earrings'];
const TONES: PersonalityTone[] = ['acolhedor', 'profissional', 'animado', 'calmo', 'analitico'];
const LANG_CODES: LanguageCode[] = ['pt-BR', 'en-US', 'es-ES', 'fr-FR'];

const HEX = /^#[0-9a-fA-F]{6}$/;

function pickEnum<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return typeof value === 'string' && (allowed as string[]).includes(value) ? (value as T) : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback;
}

/**
 * Só aceita retratos da biblioteca do projeto: o cliente envia o id e o servidor
 * resolve caminho e calibração. Impede que a API vire um proxy de imagens externas.
 */
function portrait(value: unknown, fallback: PortraitRef | null): PortraitRef | null {
  if (value === null) return null;
  if (typeof value !== 'object') return fallback;
  const body = value as Record<string, unknown>;
  const preset =
    findPortraitPreset(typeof body.presetId === 'string' ? body.presetId : null) ??
    findPortraitPreset(typeof body.src === 'string' ? body.src : null);
  return preset ? { presetId: preset.id, src: preset.src } : fallback;
}

/** Imagem gerada (Fase 3): só URL http(s) ou data URI de imagem, com teto de tamanho. */
function generatedImage(value: unknown, fallback: string | null): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') return fallback;
  const ok =
    (value.startsWith('https://') || value.startsWith('http://') || value.startsWith('data:image/')) &&
    value.length <= 2_000_000;
  return ok ? value : fallback;
}

function text(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed === '' ? fallback : trimmed.slice(0, maxLength);
}

export function createDefaultAvatar(overrides: Partial<AvatarConfig> = {}): AvatarConfig {
  const now = new Date().toISOString();
  return {
    id: overrides.id ?? crypto.randomUUID(),
    name: overrides.name ?? 'Novo avatar',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    appearance: {
      presentation: 'feminine',
      age: 30,
      faceShape: 'oval',
      skinTone: '#e0b191',
      eyeColor: '#3b5f47',
      hair: { style: 'long', color: '#3b2418' },
      features: { noseWidth: 0.5, browThickness: 0.5, jawWidth: 0.5, cheekbones: 0.5 },
      clothing: { style: 'casual', color: '#2c3e57' },
      accessory: 'none',
      portrait: null,
      ...overrides.appearance,
    },
    personality: {
      role: 'Assistente pessoal',
      tone: 'acolhedor',
      instructions: '',
      expressivity: 0.6,
      ...overrides.personality,
    },
    voice: {
      language: 'pt-BR',
      voiceURI: null,
      gender: 'feminine',
      rate: 1,
      pitch: 1,
      ...overrides.voice,
    },
  };
}

/**
 * Aceita um payload não confiável (API pública) e devolve um AvatarConfig válido.
 * Preserva id/createdAt do avatar existente e limita todos os campos numéricos.
 */
export function normalizeAvatarInput(input: unknown, existing?: AvatarConfig): AvatarConfig {
  const body = (input ?? {}) as Record<string, unknown>;
  const appearance = (body.appearance ?? {}) as Record<string, unknown>;
  const hair = (appearance.hair ?? {}) as Record<string, unknown>;
  const features = (appearance.features ?? {}) as Record<string, unknown>;
  const clothing = (appearance.clothing ?? {}) as Record<string, unknown>;
  const personality = (body.personality ?? {}) as Record<string, unknown>;
  const voice = (body.voice ?? {}) as Record<string, unknown>;
  const base = existing ?? createDefaultAvatar();

  return {
    id: existing?.id ?? (typeof body.id === 'string' && body.id.length <= 64 ? body.id : crypto.randomUUID()),
    name: text(body.name, existing?.name ?? 'Novo avatar', 48),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    appearance: {
      presentation: pickEnum(appearance.presentation, PRESENTATIONS, base.appearance.presentation),
      age: Math.round(clamp(appearance.age, 18, 70, base.appearance.age)),
      faceShape: pickEnum(appearance.faceShape, FACE_SHAPES, base.appearance.faceShape),
      skinTone: color(appearance.skinTone, base.appearance.skinTone),
      eyeColor: color(appearance.eyeColor, base.appearance.eyeColor),
      hair: {
        style: pickEnum(hair.style, HAIR_STYLES, base.appearance.hair.style),
        color: color(hair.color, base.appearance.hair.color),
      },
      features: {
        noseWidth: clamp(features.noseWidth, 0, 1, base.appearance.features.noseWidth),
        browThickness: clamp(features.browThickness, 0, 1, base.appearance.features.browThickness),
        jawWidth: clamp(features.jawWidth, 0, 1, base.appearance.features.jawWidth),
        cheekbones: clamp(features.cheekbones, 0, 1, base.appearance.features.cheekbones),
      },
      clothing: {
        style: pickEnum(clothing.style, CLOTHING, base.appearance.clothing.style),
        color: color(clothing.color, base.appearance.clothing.color),
      },
      accessory: pickEnum(appearance.accessory, ACCESSORIES, base.appearance.accessory),
      portrait: portrait(appearance.portrait, base.appearance.portrait),
      generatedImageUrl: generatedImage(appearance.generatedImageUrl, base.appearance.generatedImageUrl ?? null),
    },
    personality: {
      role: text(personality.role, base.personality.role, 60),
      tone: pickEnum(personality.tone, TONES, base.personality.tone),
      instructions:
        typeof personality.instructions === 'string'
          ? personality.instructions.slice(0, 2000)
          : base.personality.instructions,
      expressivity: clamp(personality.expressivity, 0, 1, base.personality.expressivity),
    },
    voice: {
      language: pickEnum(voice.language, LANG_CODES, base.voice.language),
      voiceURI: typeof voice.voiceURI === 'string' && voice.voiceURI.length <= 200 ? voice.voiceURI : null,
      gender: pickEnum(voice.gender, ['feminine', 'masculine', 'neutral'] as const, base.voice.gender),
      rate: clamp(voice.rate, 0.5, 1.8, base.voice.rate),
      pitch: clamp(voice.pitch, 0.5, 1.6, base.voice.pitch),
    },
  };
}

function portraitRef(presetId: string): PortraitRef | null {
  const preset = findPortraitPreset(presetId);
  return preset ? { presetId: preset.id, src: preset.src } : null;
}

export function seedAvatars(): AvatarConfig[] {
  const aurora = createDefaultAvatar({
    name: 'Aurora',
    appearance: {
      presentation: 'feminine',
      age: 29,
      faceShape: 'oval',
      skinTone: '#e3b596',
      eyeColor: '#4a6f5a',
      hair: { style: 'long', color: '#2f1d15' },
      features: { noseWidth: 0.42, browThickness: 0.4, jawWidth: 0.45, cheekbones: 0.62 },
      clothing: { style: 'casual', color: '#28425f' },
      accessory: 'earrings',
      portrait: portraitRef('iris'),
    },
    personality: {
      role: 'Recepcionista e assistente de relacionamento',
      tone: 'acolhedor',
      instructions: 'Cumprimente com cordialidade e responda em no máximo três frases.',
      expressivity: 0.72,
    },
    voice: { language: 'pt-BR', voiceURI: null, gender: 'feminine', rate: 1, pitch: 1.06 },
  });

  const kenji = createDefaultAvatar({
    name: 'Kenji',
    appearance: {
      presentation: 'masculine',
      age: 40,
      faceShape: 'oval',
      skinTone: '#dfb590',
      eyeColor: '#2f2119',
      hair: { style: 'short', color: '#141312' },
      features: { noseWidth: 0.5, browThickness: 0.58, jawWidth: 0.55, cheekbones: 0.5 },
      clothing: { style: 'lab', color: '#f2f4f8' },
      accessory: 'none',
      portrait: portraitRef('kenji'),
    },
    personality: {
      role: 'Orientador clínico',
      tone: 'profissional',
      instructions: 'Explique com clareza, cite cuidados gerais e recomende avaliação presencial quando necessário.',
      expressivity: 0.5,
    },
    voice: { language: 'pt-BR', voiceURI: null, gender: 'masculine', rate: 1, pitch: 0.95 },
  });

  const naia = createDefaultAvatar({
    name: 'Naia',
    appearance: {
      presentation: 'feminine',
      age: 30,
      faceShape: 'oval',
      skinTone: '#9a6544',
      eyeColor: '#6b5433',
      hair: { style: 'curly', color: '#221713' },
      features: { noseWidth: 0.52, browThickness: 0.6, jawWidth: 0.5, cheekbones: 0.68 },
      clothing: { style: 'casual', color: '#3c4433' },
      accessory: 'earrings',
      portrait: portraitRef('naia'),
    },
    personality: {
      role: 'Consultora de relacionamento com clientes',
      tone: 'calmo',
      instructions: 'Acolha a pessoa, confirme o que entendeu e proponha um próximo passo objetivo.',
      expressivity: 0.62,
    },
    voice: { language: 'pt-BR', voiceURI: null, gender: 'feminine', rate: 0.98, pitch: 1 },
  });

  const heitor = createDefaultAvatar({
    name: 'Heitor',
    appearance: {
      presentation: 'masculine',
      age: 38,
      faceShape: 'square',
      skinTone: '#b9835d',
      eyeColor: '#3a2a1d',
      hair: { style: 'short', color: '#1d1a17' },
      features: { noseWidth: 0.58, browThickness: 0.66, jawWidth: 0.72, cheekbones: 0.5 },
      clothing: { style: 'formal', color: '#1f2733' },
      accessory: 'none',
      portrait: null,
    },
    personality: {
      role: 'Consultor técnico de engenharia',
      tone: 'profissional',
      instructions: 'Explique de forma objetiva, sem jargão desnecessário.',
      expressivity: 0.45,
    },
    voice: { language: 'pt-BR', voiceURI: null, gender: 'masculine', rate: 0.98, pitch: 0.92 },
  });

  return [aurora, kenji, naia, heitor];
}

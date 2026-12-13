/**
 * Especialista em personagens (Fase 4): traduz traços extraídos do comando
 * em linguagem natural (PT/EN) para um prompt de geração otimizado em inglês
 * (formato que modelos como FLUX seguem melhor) e sugere nome/papel.
 * Funções puras — o planner as compõe e os testes as exercitam direto.
 */
export interface CharacterTraits {
  age?: number;
  gender?: 'woman' | 'man' | null;
  /** Papel em português, como dito pelo usuário (ex.: "concierge de farmácia"). */
  role?: string;
  /** Papel traduzido para o prompt (ex.: "pharmacy concierge"). */
  roleEn?: string;
  hairEn?: string;
  /** Frases de aparência já em inglês, prontas para o prompt. */
  appearanceEn: string[];
  /** Termos brutos extraídos, para metadados/salvamento. */
  traits: string[];
}

const ROLE_MAP: Array<{ pattern: RegExp; role: string; roleEn: string }> = [
  { pattern: /farm[áa]cia|pharmac/i, role: 'concierge de farmácia', roleEn: 'pharmacy concierge' },
  { pattern: /m[eé]dic[oa]|doctor|physician/i, role: 'médica', roleEn: 'doctor' },
  { pattern: /enfermeir/i, role: 'enfermeira', roleEn: 'nurse' },
  { pattern: /recepcionista|receptionist/i, role: 'recepcionista', roleEn: 'receptionist' },
  { pattern: /vendedor|sales/i, role: 'vendedora', roleEn: 'salesperson' },
  { pattern: /professor|teacher/i, role: 'professora', roleEn: 'teacher' },
  { pattern: /atendente|attendant/i, role: 'atendente', roleEn: 'customer service attendant' },
  { pattern: /concierge/i, role: 'concierge', roleEn: 'concierge' },
  { pattern: /gerente|manager/i, role: 'gerente', roleEn: 'manager' },
  { pattern: /consultor|consultant/i, role: 'consultora', roleEn: 'consultant' },
];

const APPEARANCE_MAP: Array<{ pattern: RegExp; en: string }> = [
  { pattern: /cabelos?\s+castanhos?|brown\s+hair/i, en: 'brown hair' },
  { pattern: /cabelos?\s+louros?|blond/i, en: 'blonde hair' },
  { pattern: /cabelos?\s+pretos?|black\s+hair/i, en: 'black hair' },
  { pattern: /cabelos?\s+ruivos?|red\s+hair/i, en: 'red hair' },
  { pattern: /cabelos?\s+cacheados?|curly/i, en: 'curly hair' },
  { pattern: /cabelos?\s+lisos?|straight\s+hair/i, en: 'straight hair' },
  { pattern: /cabelos?\s+longos?|long\s+hair/i, en: 'long hair' },
  { pattern: /cabelos?\s+escuros?|dark\s+hair/i, en: 'dark hair' },
  { pattern: /cabelos?\s+grisalhos?|gray\s+hair/i, en: 'gray hair' },
  { pattern: /olhos\s+verdes?|green\s+eyes/i, en: 'green eyes' },
  { pattern: /olhos\s+azuis?|blue\s+eyes/i, en: 'blue eyes' },
  { pattern: /olhos\s+castanhos?|brown\s+eyes/i, en: 'brown eyes' },
  { pattern: /pele\s+negra|black\s+skin/i, en: 'dark skin' },
  { pattern: /pele\s+morena|tan\s+skin/i, en: 'tan olive skin' },
  { pattern: /pele\s+clara|fair\s+skin/i, en: 'fair skin' },
  { pattern: /sorriso\s+acolhedor|warm\s+smile|sorridente|smiling/i, en: 'warm welcoming smile' },
  { pattern: /jaleco|lab\s*coat|white\s+coat/i, en: 'white lab coat' },
  { pattern: /maquiagem|makeup/i, en: 'natural makeup' },
  { pattern: /barba|beard/i, en: 'neat beard' },
  { pattern: /óculos|glasses/i, en: 'wearing elegant glasses' },
];

/** Extrai papel conhecido (com tradução) de um comando em PT/EN. */
export function extractRole(command: string): { role?: string; roleEn?: string } {
  for (const entry of ROLE_MAP) {
    if (entry.pattern.test(command)) return { role: entry.role, roleEn: entry.roleEn };
  }
  return {};
}

/** Extrai termos de aparência conhecidos, já traduzidos para o prompt. */
export function extractAppearance(command: string): string[] {
  return APPEARANCE_MAP.filter((entry) => entry.pattern.test(command)).map((entry) => entry.en);
}

/**
 * Monta o prompt de geração em inglês a partir dos traços:
 * retrato fotográfico, textura de pele natural, luz suave — o formato que
 * a Fase 1 definiu como alvo ("ultra-realista") para o provedor FLUX.
 */
export function buildGenerationPrompt(traits: CharacterTraits): string {
  const parts: string[] = ['photorealistic portrait'];
  const agePart = traits.age ? `${traits.age}-year-old ` : '';
  const genderPart = traits.gender ? `${traits.gender} ` : '';
  const rolePart = traits.roleEn ?? 'person';
  parts.push(`of a ${agePart}${genderPart}${rolePart}`);
  if (traits.hairEn) parts.push(traits.hairEn);
  parts.push(...traits.appearanceEn);
  parts.push(
    'natural skin texture with visible pores',
    'head and shoulders framing',
    'plain softly lit studio background',
    'soft window light',
    'ultra detailed, 85mm lens, sharp focus',
  );
  return parts.join(', ');
}

const FEMALE_NAMES = ['Aurora', 'Íris', 'Naia', 'Marina', 'Clara', 'Helena'];
const MALE_NAMES = ['Kenji', 'Heitor', 'Davi', 'Rafael', 'Theo', 'Miguel'];

/** Nome determinístico a partir dos traços (mesmo personagem → mesmo nome). */
export function suggestAvatarName(traits: CharacterTraits): string {
  const pool = traits.gender === 'man' ? MALE_NAMES : FEMALE_NAMES;
  const seedText = `${traits.roleEn ?? ''}|${traits.age ?? ''}|${traits.appearanceEn.join(',')}`;
  let hash = 0;
  for (const ch of seedText) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const base = pool[hash % pool.length];
  return traits.role ? `${base} · ${traits.role}` : base;
}

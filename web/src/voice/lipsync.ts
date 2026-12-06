import type { Viseme } from '../avatar/pose';

export interface VisemeSpan {
  viseme: Viseme;
  charIndex: number;
  start: number;
  end: number;
}

const CHAR_VISEME: Record<string, Viseme> = {
  a: 'A', á: 'A', à: 'A', â: 'A', ã: 'A',
  e: 'E', é: 'E', ê: 'E',
  i: 'I', í: 'I',
  o: 'O', ó: 'O', ô: 'O', õ: 'O',
  u: 'U', ú: 'U', ü: 'U',
  m: 'M', b: 'M', p: 'M',
  f: 'F', v: 'F',
  l: 'L', n: 'L', d: 'L', t: 'L',
  r: 'R',
  s: 'S', z: 'S', c: 'S', ç: 'S', x: 'S',
  w: 'W', q: 'W',
  g: 'E', k: 'E', j: 'E', h: 'E',
  y: 'I',
};

const VOWELS = new Set(['a', 'á', 'à', 'â', 'ã', 'e', 'é', 'ê', 'i', 'í', 'o', 'ó', 'ô', 'õ', 'u', 'ú', 'ü']);

export function charToViseme(char: string): Viseme | null {
  const normalized = char.toLowerCase();
  if (!/[a-zà-ÿ]/.test(normalized)) return null;
  return CHAR_VISEME[normalized] ?? 'E';
}

function charCost(char: string): number {
  const lower = char.toLowerCase();
  if (/[.,!?;:]/.test(lower)) return 2.6;
  if (/\s/.test(lower)) return 0.55;
  if (VOWELS.has(lower)) return 1.45;
  const viseme = charToViseme(lower);
  if (viseme === 'M') return 0.9;
  if (viseme === 'S' || viseme === 'F') return 0.8;
  return 1;
}

const ENERGY: Record<Viseme, number> = {
  rest: 0,
  A: 1,
  E: 0.92,
  I: 0.82,
  O: 0.95,
  U: 0.78,
  M: 0.18,
  F: 0.32,
  L: 0.62,
  R: 0.55,
  S: 0.4,
  W: 0.7,
};

/** Duração estimada da fala, usada quando o motor de síntese não informa a duração real. */
export function estimateSpeechDuration(text: string, rate = 1): number {
  const cost = [...text].reduce((total, char) => total + charCost(char), 0);
  return Math.min(90_000, Math.max(800, (cost * 74) / Math.max(0.5, rate)));
}

/**
 * Constrói uma linha do tempo de visemas para o texto.
 * A escala de tempo é relativa; quando o navegador emite eventos de boundary,
 * a linha do tempo é reancorada no caractere real (ver LipSyncDriver).
 */
export function buildVisemeTimeline(text: string, durationMs: number): { spans: VisemeSpan[]; charTimes: number[] } {
  const chars = [...text];
  const costs = chars.map(charCost);
  const total = costs.reduce((sum, value) => sum + value, 0) || 1;
  const scale = durationMs / total;

  const charTimes: number[] = [];
  const spans: VisemeSpan[] = [];
  let cursor = 0;

  chars.forEach((char, index) => {
    const cost = costs[index];
    const start = cursor;
    const end = cursor + cost * scale;
    charTimes.push(start);
    const viseme = charToViseme(char);
    if (viseme) spans.push({ viseme, charIndex: index, start, end });
    cursor = end;
  });

  charTimes.push(cursor);
  return { spans, charTimes };
}

/**
 * Conduz a sincronização labial durante a fala.
 * Combina a linha do tempo estimada com os eventos de boundary da síntese,
 * de modo que o movimento acompanhe o áudio mesmo com vozes de ritmos diferentes.
 */
export class LipSyncDriver {
  private spans: VisemeSpan[] = [];
  private charTimes: number[] = [];
  private duration = 0;
  private anchorTime = 0;
  private anchorWall = 0;
  private cursor = 0;
  private active = false;

  start(text: string, durationMs: number, now: number = performance.now()): void {
    const { spans, charTimes } = buildVisemeTimeline(text, durationMs);
    this.spans = spans;
    this.charTimes = charTimes;
    this.duration = durationMs;
    this.anchorTime = 0;
    this.anchorWall = now;
    this.cursor = 0;
    this.active = true;
  }

  notifyBoundary(charIndex: number, now: number = performance.now()): void {
    if (!this.active || this.charTimes.length === 0) return;
    const clamped = Math.min(charIndex, this.charTimes.length - 1);
    this.anchorTime = this.charTimes[clamped] ?? 0;
    this.anchorWall = now;
    this.cursor = 0;
  }

  sample(now: number = performance.now()): { viseme: Viseme; amount: number } {
    if (!this.active) return { viseme: 'rest', amount: 0 };
    const time = this.anchorTime + (now - this.anchorWall);
    if (time >= this.duration) return { viseme: 'rest', amount: 0 };

    while (this.cursor < this.spans.length - 1 && this.spans[this.cursor].end < time) {
      this.cursor += 1;
    }

    const span = this.spans[this.cursor];
    if (!span || time < span.start) return { viseme: 'rest', amount: 0 };

    const attack = Math.min(1, (time - span.start) / 22);
    const release = Math.min(1, Math.max(0, (span.end - time) / 30));
    const jitter = 0.88 + 0.12 * Math.sin(time * 0.06 + span.charIndex);
    const amount = ENERGY[span.viseme] * Math.min(attack, release + 0.25) * jitter;

    return { viseme: span.viseme, amount: Math.max(0, Math.min(1, amount)) };
  }

  stop(): void {
    this.active = false;
    this.spans = [];
    this.charTimes = [];
    this.cursor = 0;
  }

  get isActive(): boolean {
    return this.active;
  }
}

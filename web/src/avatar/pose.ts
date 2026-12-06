import type { Emotion } from '@shared/types';

export type Viseme = 'rest' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M' | 'F' | 'L' | 'R' | 'S' | 'W';

export interface FacePose {
  jawOpen: number;
  mouthWide: number;
  mouthRound: number;
  lipPress: number;
  /** -1 (frown) .. 1 (sorriso). */
  smile: number;
  browRaise: number;
  browInnerUp: number;
  browFurrow: number;
  eyeSquint: number;
  eyeWide: number;
  blink: number;
  headTiltX: number;
  headTiltY: number;
  headTiltZ: number;
  gazeX: number;
  gazeY: number;
  nod: number;
  breath: number;
}

export const POSE_KEYS: Array<keyof FacePose> = [
  'jawOpen',
  'mouthWide',
  'mouthRound',
  'lipPress',
  'smile',
  'browRaise',
  'browInnerUp',
  'browFurrow',
  'eyeSquint',
  'eyeWide',
  'blink',
  'headTiltX',
  'headTiltY',
  'headTiltZ',
  'gazeX',
  'gazeY',
  'nod',
  'breath',
];

export function createPose(overrides: Partial<FacePose> = {}): FacePose {
  return {
    jawOpen: 0,
    mouthWide: 0.12,
    mouthRound: 0,
    lipPress: 0,
    smile: 0,
    browRaise: 0,
    browInnerUp: 0,
    browFurrow: 0,
    eyeSquint: 0,
    eyeWide: 0,
    blink: 0,
    headTiltX: 0,
    headTiltY: 0,
    headTiltZ: 0,
    gazeX: 0,
    gazeY: 0,
    nod: 0,
    breath: 0,
    ...overrides,
  };
}

/** Formas de boca por visema. Valores normalizados (0..1). */
export const VISEME_SHAPES: Record<Viseme, Partial<FacePose>> = {
  rest: { jawOpen: 0.04, mouthWide: 0.12, lipPress: 0.12, mouthRound: 0 },
  A: { jawOpen: 0.95, mouthWide: 0.5, mouthRound: 0.12, lipPress: 0 },
  E: { jawOpen: 0.48, mouthWide: 0.85, mouthRound: 0, lipPress: 0 },
  I: { jawOpen: 0.26, mouthWide: 1, mouthRound: 0, lipPress: 0.05 },
  O: { jawOpen: 0.62, mouthWide: 0.05, mouthRound: 0.95, lipPress: 0 },
  U: { jawOpen: 0.3, mouthWide: 0, mouthRound: 0.9, lipPress: 0.1 },
  M: { jawOpen: 0.02, mouthWide: 0.1, mouthRound: 0, lipPress: 1 },
  F: { jawOpen: 0.1, mouthWide: 0.4, mouthRound: 0, lipPress: 0.55 },
  L: { jawOpen: 0.42, mouthWide: 0.45, mouthRound: 0.05, lipPress: 0 },
  R: { jawOpen: 0.3, mouthWide: 0.5, mouthRound: 0.15, lipPress: 0.1 },
  S: { jawOpen: 0.08, mouthWide: 0.7, mouthRound: 0, lipPress: 0.25 },
  W: { jawOpen: 0.22, mouthWide: 0.1, mouthRound: 0.7, lipPress: 0 },
};

/** Expressões-alvo por emoção, aplicadas por mistura ponderada. */
export const EXPRESSION_TARGETS: Record<Emotion, Partial<FacePose>> = {
  neutral: { smile: 0.06, browRaise: 0.04 },
  happy: { smile: 0.9, eyeSquint: 0.35, browRaise: 0.22, browInnerUp: 0.1, headTiltZ: 0.02 },
  surprise: { browRaise: 0.95, browInnerUp: 0.6, eyeWide: 0.8, jawOpen: 0.32, mouthRound: 0.35 },
  doubt: { browFurrow: 0.55, browInnerUp: 0.35, mouthWide: 0.2, lipPress: 0.35, headTiltZ: 0.16, gazeX: -0.25 },
  attention: { browRaise: 0.28, browInnerUp: 0.12, eyeWide: 0.18, headTiltX: 0.05, smile: 0.12 },
  sad: { smile: -0.45, browInnerUp: 0.85, eyeSquint: 0.28, headTiltX: 0.12, lipPress: 0.2 },
};

const LIMITS: Partial<Record<keyof FacePose, [number, number]>> = {
  jawOpen: [0, 1],
  mouthWide: [-0.4, 1.2],
  mouthRound: [0, 1],
  lipPress: [0, 1],
  smile: [-1, 1],
  browRaise: [-0.2, 1],
  browInnerUp: [0, 1],
  browFurrow: [0, 1],
  eyeSquint: [0, 1],
  eyeWide: [0, 1],
  blink: [0, 1],
  headTiltX: [-0.3, 0.3],
  headTiltY: [-0.4, 0.4],
  headTiltZ: [-0.25, 0.25],
  gazeX: [-1, 1],
  gazeY: [-1, 1],
  nod: [-1, 1],
  breath: [-1, 1],
};

export function clampPose(pose: FacePose): FacePose {
  const next = { ...pose };
  for (const key of POSE_KEYS) {
    const limit = LIMITS[key];
    if (!limit) continue;
    const value = next[key];
    next[key] = Math.min(limit[1], Math.max(limit[0], Number.isFinite(value) ? value : 0));
  }
  return next;
}

export function lerp(value: number, target: number, alpha: number): number {
  return value + (target - value) * Math.min(1, Math.max(0, alpha));
}

export function lerpPose(current: FacePose, target: FacePose, alpha: number): FacePose {
  const next = { ...current };
  for (const key of POSE_KEYS) next[key] = lerp(current[key], target[key], alpha);
  return clampPose(next);
}

/** Mistura uma pose-alvo sobre a pose base com o peso informado (0..1). */
export function blendPose(base: FacePose, target: Partial<FacePose>, weight: number): FacePose {
  if (weight <= 0) return base;
  const next = { ...base };
  for (const key of POSE_KEYS) {
    const value = target[key];
    if (value === undefined) continue;
    next[key] = base[key] + (value - base[key]) * Math.min(1, weight);
  }
  return clampPose(next);
}

/** Soma as contribuições de cada expressão ponderada, partindo de uma pose neutra. */
export function computeExpressionPose(weights: Record<Emotion, number>): FacePose {
  const neutral = createPose();
  const pose = createPose();
  for (const [emotion, weight] of Object.entries(weights) as Array<[Emotion, number]>) {
    if (weight <= 0.001) continue;
    const target = EXPRESSION_TARGETS[emotion];
    for (const key of POSE_KEYS) {
      const value = target[key];
      if (value === undefined) continue;
      pose[key] += (value - neutral[key]) * weight;
    }
  }
  return clampPose(pose);
}

export function applyViseme(pose: FacePose, viseme: Viseme, amount: number): FacePose {
  return blendPose(pose, VISEME_SHAPES[viseme] ?? VISEME_SHAPES.rest, Math.min(1, Math.max(0, amount)));
}

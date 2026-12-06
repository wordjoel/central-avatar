import type { Emotion } from '@shared/types';
import { expressionWeightsFor } from './expression';
import { applyViseme, clampPose, computeExpressionPose, createPose, type FacePose, type Viseme } from './pose';

export type ConversationState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted' | 'error';

const STATE_EMOTION: Record<ConversationState, Emotion> = {
  idle: 'neutral',
  listening: 'attention',
  thinking: 'doubt',
  speaking: 'neutral',
  interrupted: 'surprise',
  error: 'sad',
};

const BLINK_MIN = 1.9;
const BLINK_MAX = 5.6;

export interface AnimatorOptions {
  random?: () => number;
  expressivity?: number;
}

/**
 * Motor de animação: piscadas naturais, sacadas oculares, micro-movimentos de cabeça,
 * respiração, expressões por estado e sincronização labial.
 * É puro (sem DOM) para poder ser testado fora do navegador.
 */
export class AvatarAnimator {
  private readonly random: () => number;
  private clock = 0;
  private state: ConversationState = 'idle';
  private weights: Record<Emotion, number> = { neutral: 1, happy: 0, surprise: 0, doubt: 0, attention: 0, sad: 0 };
  private targetWeights: Record<Emotion, number> = { ...this.weights };

  private blinkCountdown = 1.2;
  private blinkProgress = -1;
  private blinkQueue = 0;

  private saccadeCountdown = 0.8;
  private gazeTarget = { x: 0, y: 0 };
  private gaze = { x: 0, y: 0 };

  private nodCountdown = 3.1;
  private nodProgress = -1;

  private viseme: Viseme = 'rest';
  private visemeAmount = 0;
  private smoothedVisemeAmount = 0;

  private emotionTarget: Emotion = 'neutral';
  private emotionHold = 0;

  expressivity: number;

  constructor(options: AnimatorOptions = {}) {
    this.random = options.random ?? Math.random;
    this.expressivity = options.expressivity ?? 0.6;
  }

  setState(state: ConversationState): void {
    this.state = state;
  }

  getState(): ConversationState {
    return this.state;
  }

  /** Reação pontual (ex.: emoção da resposta recebida), mantida por alguns segundos. */
  setEmotion(emotion: Emotion, holdSeconds = 2.4): void {
    this.emotionTarget = emotion;
    this.emotionHold = Math.max(0.1, holdSeconds);
  }

  setSpeech(viseme: Viseme, amount: number): void {
    this.viseme = viseme;
    this.visemeAmount = Math.min(1, Math.max(0, amount));
  }

  /** Fato: avança um quadro e devolve a pose resultante. */
  update(dt: number): FacePose {
    const delta = Math.min(0.1, Math.max(0, dt));
    this.clock += delta;
    this.advanceBlink(delta);
    this.advanceGaze(delta);
    this.advanceNod(delta);

    if (this.emotionHold > 0) {
      this.emotionHold = Math.max(0, this.emotionHold - delta);
      this.targetWeights = expressionWeightsFor(this.emotionTarget);
    } else if (this.state === 'thinking') {
      this.targetWeights = expressionWeightsFor('doubt');
    } else {
      this.targetWeights = expressionWeightsFor(STATE_EMOTION[this.state]);
    }

    const blend = 1 - Math.exp(-delta / 0.22);
    for (const key of Object.keys(this.weights) as Emotion[]) {
      this.weights[key] += (this.targetWeights[key] - this.weights[key]) * blend;
    }

    const expression = computeExpressionPose(this.weights);
    const pose = createPose(expression);
    const expressivity = this.expressivity;

    // Movimento contínuo de cabeça e respiração (sempre presente).
    pose.headTiltY += Math.sin(this.clock * 0.31) * 0.035 * (0.4 + expressivity * 0.6);
    pose.headTiltX += Math.sin(this.clock * 0.23 + 1.1) * 0.022 * (0.4 + expressivity * 0.6);
    pose.headTiltZ += Math.sin(this.clock * 0.17 + 0.4) * 0.018 * expressivity;
    pose.breath = Math.sin(this.clock * 1.05);

    if (this.nodProgress >= 0) {
      const nod = Math.sin(Math.PI * this.nodProgress);
      pose.headTiltX += nod * 0.075 * (0.5 + expressivity * 0.5);
      pose.browRaise += nod * 0.12;
    }

    if (this.state === 'listening') {
      // Escuta ativa: leve inclinação à frente e olhar no interlocutor.
      pose.headTiltX += 0.03;
      pose.gazeY -= 0.05 * Math.sin(this.clock * 0.9);
      pose.nod = Math.sin(this.clock * 1.4) * 0.35;
    }

    if (this.state === 'thinking') {
      pose.gazeX += Math.sin(this.clock * 1.1) * 0.22;
      pose.gazeY += 0.16;
      pose.headTiltZ += 0.05;
    }

    if (this.state === 'interrupted') {
      pose.jawOpen = Math.max(pose.jawOpen, 0.16);
      pose.eyeWide = Math.max(pose.eyeWide, 0.4);
    }

    pose.gazeX += this.gaze.x;
    pose.gazeY += this.gaze.y;
    pose.blink = this.blinkProgress >= 0 ? Math.sin(Math.PI * this.blinkProgress) : 0;

    this.smoothedVisemeAmount +=
      ((this.state === 'speaking' ? this.visemeAmount : 0) - this.smoothedVisemeAmount) *
      (1 - Math.exp(-delta / 0.045));

    const withMouth =
      this.smoothedVisemeAmount > 0.01
        ? applyViseme(pose, this.viseme, this.smoothedVisemeAmount)
        : pose;

    return clampPose(withMouth);
  }

  private advanceBlink(delta: number): void {
    if (this.blinkProgress >= 0) {
      this.blinkProgress += delta / 0.16;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = -1;
        if (this.blinkQueue > 0) {
          this.blinkQueue -= 1;
          this.blinkProgress = 0;
        } else {
          this.blinkCountdown = BLINK_MIN + this.random() * (BLINK_MAX - BLINK_MIN);
        }
      }
      return;
    }

    this.blinkCountdown -= delta;
    if (this.blinkCountdown <= 0) {
      this.blinkProgress = 0;
      // 14% de chance de piscada dupla — detalhe que evita o olhar "robótico".
      if (this.random() < 0.14) this.blinkQueue = 1;
    }
  }

  private advanceGaze(delta: number): void {
    this.saccadeCountdown -= delta;
    if (this.saccadeCountdown <= 0) {
      const spread = 0.35;
      this.gazeTarget = {
        x: (this.random() * 2 - 1) * spread,
        y: (this.random() * 2 - 1) * spread * 0.6,
      };
      this.saccadeCountdown = 0.9 + this.random() * 2.4;
    }
    // Sacadas são rápidas: suavização curta.
    const blend = 1 - Math.exp(-delta / 0.09);
    this.gaze.x += (this.gazeTarget.x - this.gaze.x) * blend;
    this.gaze.y += (this.gazeTarget.y - this.gaze.y) * blend;
  }

  private advanceNod(delta: number): void {
    if (this.nodProgress >= 0) {
      this.nodProgress += delta / 0.7;
      if (this.nodProgress >= 1) {
        this.nodProgress = -1;
        this.nodCountdown = 2.4 + this.random() * 4;
      }
      return;
    }
    if (this.state !== 'listening') return;
    this.nodCountdown -= delta;
    if (this.nodCountdown <= 0) this.nodProgress = 0;
  }
}

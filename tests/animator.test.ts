import { describe, expect, it } from 'vitest';
import { AvatarAnimator } from '../web/src/avatar/animator';
import { expressionWeightsFor } from '../web/src/avatar/expression';
import { applyViseme, clampPose, computeExpressionPose, createPose } from '../web/src/avatar/pose';

function simulate(animator: AvatarAnimator, seconds: number, step = 1 / 60) {
  const frames = Math.round(seconds / step);
  const poses = [];
  for (let i = 0; i < frames; i += 1) poses.push(animator.update(step));
  return poses;
}

describe('motor de animação', () => {
  it('produz piscadas naturais', () => {
    const animator = new AvatarAnimator({ random: () => 0.5, expressivity: 0.6 });
    const poses = simulate(animator, 8);
    const blinks = poses.filter((pose) => pose.blink > 0.2);
    expect(blinks.length).toBeGreaterThan(0);
    expect(Math.max(...poses.map((pose) => pose.blink))).toBeGreaterThan(0.9);
  });

  it('mantém o olhar e a cabeça em micro-movimento contínuo', () => {
    const animator = new AvatarAnimator({ random: () => 0.3 });
    const poses = simulate(animator, 6);
    const headY = poses.map((pose) => pose.headTiltY);
    expect(Math.max(...headY) - Math.min(...headY)).toBeGreaterThan(0.005);
    expect(Math.max(...poses.map((pose) => pose.breath))).toBeGreaterThan(0.5);
  });

  it('abre a boca conforme o visema durante a fala', () => {
    const animator = new AvatarAnimator();
    animator.setState('speaking');
    animator.setSpeech('A', 1);
    const poses = simulate(animator, 0.4);
    expect(Math.max(...poses.map((pose) => pose.jawOpen))).toBeGreaterThan(0.5);
  });

  it('não abre a boca fora do estado de fala', () => {
    const animator = new AvatarAnimator();
    animator.setState('listening');
    animator.setSpeech('A', 1);
    const poses = simulate(animator, 0.4);
    expect(Math.max(...poses.map((pose) => pose.jawOpen))).toBeLessThan(0.2);
  });

  it('demonstra emoção por tempo limitado', () => {
    const animator = new AvatarAnimator();
    animator.setEmotion('happy');
    const poses = simulate(animator, 1.4);
    expect(Math.max(...poses.map((pose) => pose.smile))).toBeGreaterThan(0.5);
  });

  it('mantém todos os parâmetros dentro dos limites', () => {
    const pose = clampPose(createPose({ jawOpen: 9, gazeX: -12, smile: 4, blink: 3 }));
    expect(pose.jawOpen).toBe(1);
    expect(pose.gazeX).toBe(-1);
    expect(pose.smile).toBe(1);
    expect(pose.blink).toBe(1);
  });
});

describe('modelo de pose', () => {
  it('mistura expressões ponderadas', () => {
    const happy = computeExpressionPose(expressionWeightsFor('happy'));
    const sad = computeExpressionPose(expressionWeightsFor('sad'));
    expect(happy.smile).toBeGreaterThan(0.5);
    expect(sad.smile).toBeLessThan(0);
    expect(sad.browInnerUp).toBeGreaterThan(0.5);
  });

  it('aplica visema alterando abertura e arredondamento da boca', () => {
    const pose = applyViseme(createPose(), 'O', 1);
    expect(pose.mouthRound).toBeGreaterThan(0.8);
    expect(pose.jawOpen).toBeGreaterThan(0.4);

    const closed = applyViseme(createPose(), 'M', 1);
    expect(closed.lipPress).toBeGreaterThan(0.9);
    expect(closed.jawOpen).toBeLessThan(0.1);
  });
});

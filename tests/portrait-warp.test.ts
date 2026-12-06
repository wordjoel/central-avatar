import { describe, expect, it } from 'vitest';
import { findPortraitPreset, PORTRAIT_PRESETS } from '@shared/portraits';
import { createPose, type FacePose } from '../web/src/avatar/pose';
import {
  MAX_WARP_POINTS,
  mouthOpenAmount,
  PANEL_ASPECT,
  textureWindow,
  warpPoints,
} from '../web/src/avatar/portrait/warp';

function pose(overrides: Partial<FacePose> = {}): FacePose {
  return createPose(overrides);
}

const calibration = PORTRAIT_PRESETS[0].calibration;

function findPoint(points: ReturnType<typeof warpPoints>, x: number, y: number) {
  return points.reduce((best, point) => {
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
    return distance < best.distance ? { point, distance } : best;
  }, { point: points[0], distance: Number.POSITIVE_INFINITY }).point;
}

describe('biblioteca de retratos', () => {
  it('tem ids e caminhos únicos, com calibração dentro da imagem', () => {
    const ids = new Set(PORTRAIT_PRESETS.map((preset) => preset.id));
    const sources = new Set(PORTRAIT_PRESETS.map((preset) => preset.src));
    expect(ids.size).toBe(PORTRAIT_PRESETS.length);
    expect(sources.size).toBe(PORTRAIT_PRESETS.length);

    for (const preset of PORTRAIT_PRESETS) {
      const { calibration: calibrationValue } = preset;
      expect(preset.src.startsWith('/portraits/')).toBe(true);
      expect(preset.variants.open.startsWith('/portraits/')).toBe(true);
      expect(preset.variants.closed.startsWith('/portraits/')).toBe(true);
      expect(new Set([preset.src, preset.variants.open, preset.variants.closed]).size).toBe(3);
      expect(preset.aspect).toBeGreaterThan(0.5);
      expect(calibrationValue.faceX).toBeGreaterThan(0.2);
      expect(calibrationValue.faceX).toBeLessThan(0.8);
      expect(calibrationValue.browY).toBeLessThan(calibrationValue.eyeY);
      expect(calibrationValue.eyeY).toBeLessThan(calibrationValue.mouthY);
      expect(calibrationValue.mouthY).toBeLessThan(calibrationValue.chinY);
      expect(calibrationValue.chinY).toBeLessThan(1);
      expect(calibrationValue.eyeOffsetX).toBeGreaterThan(0);
      expect(calibrationValue.mouthHalfWidth).toBeGreaterThan(0);
      expect(calibrationValue.eyeRadius).toBeGreaterThan(0);
    }
  });

  it('resolve preset por id e por caminho, e devolve null para desconhecidos', () => {
    expect(findPortraitPreset('iris')?.id).toBe('iris');
    expect(findPortraitPreset('/portraits/noir.jpg')?.id).toBe('naia');
    expect(findPortraitPreset('https://exemplo.com/foto.jpg')).toBeNull();
    expect(findPortraitPreset(null)).toBeNull();
  });
});

describe('deformação por pose facial', () => {
  it('não deforma nada na pose neutra', () => {
    const points = warpPoints(pose(), calibration);
    for (const point of points) {
      expect(Math.abs(point.dx)).toBeLessThan(1e-9);
      expect(Math.abs(point.dy)).toBeLessThan(1e-9);
      expect(point.radius).toBeGreaterThan(0);
    }
  });

  it('respeita o limite de pontos do shader', () => {
    expect(warpPoints(pose({ jawOpen: 1, blink: 1, smile: 1 }), calibration).length).toBeLessThanOrEqual(
      MAX_WARP_POINTS,
    );
  });

  it('abre a mandíbula: queixo desce e lábio superior sobe', () => {
    const points = warpPoints(pose({ jawOpen: 1 }), calibration);
    const chin = findPoint(points, calibration.faceX, 1 - (calibration.chinY - 0.004));
    const upperLip = findPoint(points, calibration.faceX, 1 - (calibration.mouthY - calibration.mouthHalfWidth * 0.24));
    // Amplitude pequena de propósito: a abertura real da boca vem do morph com a variante.
    expect(chin.dy).toBeLessThan(-0.01);
    expect(upperLip.dy).toBeGreaterThan(0);
  });

  it('piscar não desloca pixels: a pálpebra é sintetizada no shader', () => {
    const points = warpPoints(pose({ blink: 1 }), calibration);
    for (const point of points) {
      expect(Math.abs(point.dx)).toBeLessThan(1e-9);
      expect(Math.abs(point.dy)).toBeLessThan(1e-9);
    }
  });

  it('sorrir eleva e afasta os cantos da boca simetricamente', () => {
    const points = warpPoints(pose({ smile: 1 }), calibration);
    const left = findPoint(points, calibration.faceX - calibration.mouthHalfWidth, 1 - (calibration.mouthY + 0.002));
    const right = findPoint(points, calibration.faceX + calibration.mouthHalfWidth, 1 - (calibration.mouthY + 0.002));
    expect(left.dy).toBeGreaterThan(0);
    expect(right.dy).toBeCloseTo(left.dy, 6);
    expect(left.dx).toBeLessThan(0);
    expect(right.dx).toBeCloseTo(-left.dx, 6);
  });

  it('arredondar a boca puxa os cantos para dentro', () => {
    const points = warpPoints(pose({ mouthRound: 1, jawOpen: 0 }), calibration);
    const left = findPoint(points, calibration.faceX - calibration.mouthHalfWidth, 1 - (calibration.mouthY + 0.002));
    expect(left.dx).toBeGreaterThan(0);
  });

  it('olhar desloca as duas íris na mesma direção', () => {
    const points = warpPoints(pose({ gazeX: 1, gazeY: 1 }), calibration);
    const left = findPoint(points, calibration.faceX - calibration.eyeOffsetX, 1 - calibration.eyeY);
    const right = findPoint(points, calibration.faceX + calibration.eyeOffsetX, 1 - calibration.eyeY);
    expect(left.dx).toBeGreaterThan(0);
    expect(right.dx).toBeGreaterThan(0);
    expect(left.dy).toBeLessThan(0);
  });

  it('abre a cavidade bucal apenas quando a boca abre', () => {
    expect(mouthOpenAmount(pose())).toBeCloseTo(0, 5);
    expect(mouthOpenAmount(pose({ jawOpen: 1 }))).toBeGreaterThan(0.8);
    expect(mouthOpenAmount(pose({ jawOpen: 5 }))).toBeLessThanOrEqual(0.95);
  });
});

describe('enquadramento do retrato', () => {
  it('mantém a janela de textura dentro da imagem', () => {
    for (const preset of PORTRAIT_PRESETS) {
      const window = textureWindow(preset);
      expect(window.scaleX).toBeGreaterThan(0);
      expect(window.scaleX).toBeLessThanOrEqual(1);
      expect(window.scaleY).toBeGreaterThan(0);
      expect(window.scaleY).toBeLessThanOrEqual(1);
      expect(window.offsetX).toBeGreaterThanOrEqual(0);
      expect(window.offsetY).toBeGreaterThanOrEqual(0);
      expect(window.offsetX + window.scaleX).toBeLessThanOrEqual(1 + 1e-9);
      expect(window.offsetY + window.scaleY).toBeLessThanOrEqual(1 + 1e-9);
      expect(window.panelAspect).toBe(PANEL_ASPECT);
    }
  });

  it('enquadra o rosto na horizontal', () => {
    const window = textureWindow(PORTRAIT_PRESETS[0]);
    const center = window.offsetX + window.scaleX / 2;
    expect(Math.abs(center - PORTRAIT_PRESETS[0].calibration.faceX)).toBeLessThan(1e-9);
  });
});

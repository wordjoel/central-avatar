import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AvatarConfig, Emotion } from '@shared/types';
import { findPortraitPreset } from '@shared/portraits';
import { AvatarAnimator, type ConversationState } from './animator';
import type { FacePose, Viseme } from './pose';
import { AvatarScene } from './scene';
import { PortraitScene } from './portrait/PortraitScene';

export interface AvatarStageHandle {
  setConversationState: (state: ConversationState) => void;
  setSpeech: (viseme: Viseme, amount: number) => void;
  react: (emotion: Emotion, holdSeconds?: number) => void;
}

interface AvatarStageProps {
  avatar: AvatarConfig;
  className?: string;
}

/** Contrato comum entre o rig 3D e o palco fotorrealista. */
interface AvatarEngine {
  setPose: (pose: FacePose, expressivity?: number) => void;
  setConfig: (config: AvatarConfig) => void;
  resize: (width: number, height: number) => void;
  render: () => void;
  dispose: () => void;
}

/**
 * Palco do avatar. Com `appearance.portrait` usa o motor fotorrealista; sem ele,
 * o rig 3D paramétrico. Recebe comandos imperativos para não re-renderizar o React.
 */
export const AvatarStage = forwardRef<AvatarStageHandle, AvatarStageProps>(function AvatarStage(
  { avatar, className = '' },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AvatarEngine | null>(null);
  const animatorRef = useRef<AvatarAnimator>(new AvatarAnimator({ expressivity: avatar.personality.expressivity }));
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const portrait = avatar.appearance.portrait ? findPortraitPreset(avatar.appearance.portrait.presetId) : null;
  const portraitId = portrait?.id ?? null;

  useImperativeHandle(
    ref,
    () => ({
      setConversationState: (state: ConversationState) => animatorRef.current.setState(state),
      setSpeech: (viseme: Viseme, amount: number) => animatorRef.current.setSpeech(viseme, amount),
      react: (emotion: Emotion, holdSeconds?: number) => animatorRef.current.setEmotion(emotion, holdSeconds),
    }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    setFailed(false);
    setReady(!portraitId);

    let engine: AvatarEngine;
    try {
      engine =
        portraitId !== null
          ? new PortraitScene(canvas, avatar, {
              onReady: () => setReady(true),
              onError: () => setFailed(true),
            })
          : new AvatarScene(canvas, avatar);
    } catch {
      setFailed(true);
      return;
    }
    engineRef.current = engine;

    const resize = (): void => {
      const rect = container.getBoundingClientRect();
      engine.resize(rect.width, rect.height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let frame = 0;
    let previous = performance.now();
    const loop = (now: number): void => {
      const dt = (now - previous) / 1000;
      previous = now;
      const pose = animatorRef.current.update(dt);
      engine.setPose(pose, animatorRef.current.expressivity);
      engine.render();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
    // O motor é recriado só quando o modo de renderização muda (rig ↔ retrato).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitId]);

  useEffect(() => {
    engineRef.current?.setConfig(avatar);
    animatorRef.current.expressivity = avatar.personality.expressivity;
  }, [avatar]);

  return (
    <div ref={containerRef} className={`avatar-stage${portrait ? ' is-portrait' : ''} ${className}`.trim()}>
      {portrait && (
        <div
          className="portrait-backdrop"
          style={{ backgroundImage: `url(${portrait.src})` }}
          aria-hidden="true"
        />
      )}
      <canvas
        key={portraitId ?? 'rig'}
        ref={canvasRef}
        aria-label={portrait ? `Avatar fotorrealista de ${avatar.name}` : `Avatar 3D de ${avatar.name}`}
      />
      {portrait && !ready && !failed && <div className="avatar-stage-loading">Carregando retrato…</div>}
      {failed && (
        <div className="avatar-stage-fallback">
          <strong>{portrait ? 'Falha ao carregar o retrato' : 'WebGL indisponível'}</strong>
          <p className="muted small">
            {portrait
              ? 'O ativo do retrato não pôde ser carregado. Verifique se o arquivo existe em /portraits e recarregue a página.'
              : 'Este navegador não conseguiu inicializar o motor 3D. A conversa por voz continua funcionando sem a renderização do avatar.'}
          </p>
        </div>
      )}
    </div>
  );
});

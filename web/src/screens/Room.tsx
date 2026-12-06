import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { AvatarConfig, Emotion, ProviderId } from '@shared/types';
import { api } from '../api/client';
import { AvatarStage, type AvatarStageHandle } from '../avatar/AvatarStage';
import type { ConversationState } from '../avatar/animator';
import { useApp } from '../state/AppState';
import { useNav } from '../state/NavContext';
import { Badge, Button, Card, EmptyState, Notice } from '../ui/controls';
import { BrowserRecognizer, BrowserSpeaker } from '../voice/VoiceEngine';
import { estimateSpeechDuration, LipSyncDriver } from '../voice/lipsync';

interface RoomMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string;
  provider?: ProviderId;
  latencyMs?: number;
}

const STATE_LABEL: Record<ConversationState, string> = {
  idle: 'Aguardando',
  listening: 'Escutando',
  thinking: 'Processando',
  speaking: 'Respondendo',
  interrupted: 'Interrompido',
  error: 'Erro de conexão',
};

export function Room(): JSX.Element {
  const { selected: avatar, avatars, selectAvatar, refreshConversations, provider: providerStatus } = useApp();
  const nav = useNav();

  const stageRef = useRef<AvatarStageHandle | null>(null);
  const speakerRef = useRef(new BrowserSpeaker());
  const driverRef = useRef(new LipSyncDriver());
  const recognizerRef = useRef<BrowserRecognizer | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const micEnabledRef = useRef(false);
  const speakingRef = useRef(false);
  const busyRef = useRef(false);
  const avatarRef = useRef<AvatarConfig | null>(avatar);
  const logRef = useRef<HTMLDivElement | null>(null);
  const watchdogRef = useRef<number | null>(null);

  const [state, setState] = useState<ConversationState>('idle');
  const [micEnabled, setMicEnabled] = useState(false);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [interim, setInterim] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [latency, setLatency] = useState<number | null>(null);
  const [lastProvider, setLastProvider] = useState<ProviderId | null>(null);
  const [draft, setDraft] = useState('');
  const [interruptions, setInterruptions] = useState(0);
  const [support, setSupport] = useState({ stt: false, tts: false });

  useEffect(() => {
    avatarRef.current = avatar;
  }, [avatar]);

  const applyState = useCallback((next: ConversationState) => {
    setState(next);
    stageRef.current?.setConversationState(next);
  }, []);

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    clearWatchdog();
    speakerRef.current.cancel();
    driverRef.current.stop();
    speakingRef.current = false;
  }, [clearWatchdog]);

  const finishTurn = useCallback(() => {
    applyState(micEnabledRef.current ? 'listening' : 'idle');
  }, [applyState]);

  const speak = useCallback(
    (text: string, emotion: Emotion) => {
      const current = avatarRef.current;
      if (!current) return;
      stopSpeaking();
      stageRef.current?.react(emotion);
      applyState('speaking');
      speakingRef.current = true;
      setCaption(text);

      const duration = estimateSpeechDuration(text, current.voice.rate);
      driverRef.current.start(text, duration);

      /**
       * Degradação graciosa: sem áudio (voz indisponível ou erro de síntese),
       * o avatar continua animando a fala no tempo estimado e a interface informa.
       */
      const runSilentLipSync = (notice: string): void => {
        setNotices((current) =>
          current.some((item) => item.startsWith('Síntese de voz')) ? current : [...current, notice],
        );
        driverRef.current.stop();
        driverRef.current.start(text, duration);
        clearWatchdog();
        watchdogRef.current = window.setTimeout(() => {
          if (!speakingRef.current) return;
          speakingRef.current = false;
          driverRef.current.stop();
          setCaption('');
          finishTurn();
        }, duration + 400);
      };

      // Watchdog: alguns navegadores/ambientes sem dispositivo de áudio nunca
      // emitem onend na síntese. Sem isto o avatar ficaria preso em "Respondendo".
      clearWatchdog();
      watchdogRef.current = window.setTimeout(() => {
        if (!speakingRef.current) return;
        speakerRef.current.cancel();
        driverRef.current.stop();
        speakingRef.current = false;
        setCaption('');
        finishTurn();
      }, duration + 3000);

      const started = speakerRef.current.speak(
        text,
        {
          lang: current.voice.language,
          voiceURI: current.voice.voiceURI,
          rate: current.voice.rate,
          pitch: current.voice.pitch,
          gender: current.voice.gender,
        },
        {
          onBoundary: (charIndex) => driverRef.current.notifyBoundary(charIndex),
          onEnd: () => {
            if (!speakingRef.current) return;
            clearWatchdog();
            speakingRef.current = false;
            driverRef.current.stop();
            setCaption('');
            finishTurn();
          },
          onError: (message) => {
            if (!speakingRef.current) return;
            speakerRef.current.cancel();
            runSilentLipSync(`Síntese de voz falhou (${message}). A resposta está sendo animada sem áudio.`);
          },
        },
      );

      if (!started) {
        runSilentLipSync(
          'Síntese de voz indisponível neste navegador: o lip sync roda no tempo estimado, mas sem áudio.',
        );
      }
    },
    [applyState, clearWatchdog, finishTurn, stopSpeaking],
  );

  const interrupt = useCallback(() => {
    if (!speakingRef.current) return;
    stopSpeaking();
    setCaption('');
    applyState('interrupted');
    stageRef.current?.react('surprise');
    setInterruptions((total) => total + 1);
    window.setTimeout(() => {
      if (!speakingRef.current) applyState(micEnabledRef.current ? 'listening' : 'idle');
    }, 800);
  }, [applyState, stopSpeaking]);

  const sendMessage = useCallback(
    async (raw: string) => {
      const current = avatarRef.current;
      const text = raw.trim();
      if (!current || text === '' || busyRef.current) return;

      busyRef.current = true;
      stopSpeaking();
      setError(null);
      setInterim('');
      setMessages((previous) => [...previous, { role: 'user', content: text, at: new Date().toISOString() }]);
      applyState('thinking');

      try {
        const response = await api.chat({
          avatarId: current.id,
          sessionId: sessionIdRef.current ?? undefined,
          message: text,
          language: current.voice.language,
        });
        sessionIdRef.current = response.conversationId;
        setLatency(response.latencyMs);
        setLastProvider(response.provider);
        setMessages((previous) => [
          ...previous,
          {
            role: 'assistant',
            content: response.reply,
            at: new Date().toISOString(),
            provider: response.provider,
            latencyMs: response.latencyMs,
          },
        ]);
        void refreshConversations();
        speak(response.reply, response.emotion);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Falha ao obter resposta da IA.');
        applyState('error');
        stageRef.current?.react('sad');
      } finally {
        busyRef.current = false;
      }
    },
    [applyState, refreshConversations, speak, stopSpeaking],
  );

  const handlersRef = useRef({
    onFinal: (_text: string) => undefined,
    onSpeechStart: () => undefined,
  });

  useEffect(() => {
    handlersRef.current = {
      onFinal: (text: string) => {
        setInterim('');
        if (speakingRef.current) interrupt();
        void sendMessage(text);
      },
      onSpeechStart: () => {
        if (speakingRef.current) interrupt();
      },
    };
  }, [interrupt, sendMessage]);

  // Motor de reconhecimento (Web Speech API)
  useEffect(() => {
    setSupport({ stt: false, tts: speakerRef.current.supported });

    const recognizer = new BrowserRecognizer({
      onInterim: (text) => setInterim(text),
      onFinal: (text) => handlersRef.current.onFinal(text),
      onSpeechStart: () => handlersRef.current.onSpeechStart(),
      onError: (code, message) => {
        if (code === 'no-speech' || code === 'aborted') return;
        setError(message);
        if (code === 'not-allowed' || code === 'audio-capture' || code === 'service-not-allowed') {
          micEnabledRef.current = false;
          setMicEnabled(false);
          applyState('error');
        }
      },
      onEnd: () => {
        if (!micEnabledRef.current || speakingRef.current) return;
        window.setTimeout(() => {
          if (micEnabledRef.current && !speakingRef.current) {
            recognizer.start(avatarRef.current?.voice.language ?? 'pt-BR');
          }
        }, 450);
      },
    });

    recognizerRef.current = recognizer;
    setSupport((current) => ({ ...current, stt: recognizer.supported }));
    if (!recognizer.supported) {
      setNotices((current) => [
        ...current,
        'Reconhecimento de fala não é suportado neste navegador. Use o campo de texto da sala (mesmo caminho de IA e voz).',
      ]);
    }

    return () => {
      recognizer.abort();
      recognizerRef.current = null;
    };
  }, [applyState]);

  // Lip sync: amostra a linha do tempo a cada quadro e alimenta o rig facial.
  useEffect(() => {
    let frame = 0;
    const tick = (): void => {
      const { viseme, amount } = driverRef.current.sample();
      stageRef.current?.setSpeech(viseme, amount);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, interim]);

  useEffect(() => {
    const lang = avatar?.voice.language ?? 'pt-BR';
    if (!micEnabledRef.current) return;
    const recognizer = recognizerRef.current;
    if (!recognizer) return;
    recognizer.abort();
    const timer = window.setTimeout(() => {
      if (micEnabledRef.current) recognizer.start(lang);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [avatar?.voice.language]);

  useEffect(
    () => () => {
      if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
      speakerRef.current.cancel();
      driverRef.current.stop();
      recognizerRef.current?.abort();
    },
    [],
  );

  const toggleMic = useCallback(() => {
    const recognizer = recognizerRef.current;
    if (micEnabledRef.current) {
      micEnabledRef.current = false;
      setMicEnabled(false);
      recognizer?.stop();
      if (!speakingRef.current) applyState('idle');
      return;
    }
    if (!recognizer?.supported) {
      setError('Reconhecimento de fala não é suportado neste navegador. Use o campo de texto.');
      applyState('error');
      return;
    }
    micEnabledRef.current = true;
    setMicEnabled(true);
    setError(null);
    recognizer.start(avatarRef.current?.voice.language ?? 'pt-BR');
    applyState('listening');
  }, [applyState]);

  const endSession = useCallback(() => {
    micEnabledRef.current = false;
    setMicEnabled(false);
    recognizerRef.current?.abort();
    stopSpeaking();
    setInterim('');
    setCaption('');
    sessionIdRef.current = null;
    setMessages([]);
    setLatency(null);
    setInterruptions(0);
    applyState('idle');
    void refreshConversations();
  }, [applyState, refreshConversations, stopSpeaking]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = draft;
    setDraft('');
    if (speakingRef.current) interrupt();
    void sendMessage(text);
  };

  if (!avatar) {
    return (
      <Card title="Sala de conversa" subtitle="Nenhum avatar selecionado">
        <EmptyState title="Selecione um avatar para conversar">
          Escolha um personagem na biblioteca para iniciar a conversa por voz.
        </EmptyState>
        <Button variant="primary" onClick={() => nav.go('library')}>
          Abrir biblioteca
        </Button>
      </Card>
    );
  }

  if (avatars.length === 0) {
    return (
      <Card>
        <EmptyState title="Nenhum avatar configurado">Crie um avatar para abrir a sala.</EmptyState>
      </Card>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sala de conversa</h1>
          <p className="page-sub">
            Fale com {avatar.name} usando o microfone. O avatar escuta, processa, responde em voz alta e pode ser
            interrompido a qualquer momento.
          </p>
        </div>
        <div className="section-actions">
          <select value={avatar.id} onChange={(event) => selectAvatar(event.target.value)} aria-label="Trocar avatar">
            {avatars.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <Button onClick={() => nav.go('voice')}>Configurar voz</Button>
        </div>
      </div>

      {error && (
        <Notice tone="danger" title="Falha na sala">
          {error}
        </Notice>
      )}
      {notices.map((notice) => (
        <Notice key={notice} tone="warn" title="Aviso">
          {notice}
        </Notice>
      ))}

      <div className="grid grid-room">
        <section className="room-stage">
          <AvatarStage ref={stageRef} avatar={avatar} />

          <div className="stage-overlay">
            <div className="stage-top">
              <div className="stage-name">
                <strong>{avatar.name}</strong>
                <span>
                  {avatar.personality.role} · {avatar.voice.language}
                </span>
              </div>
              <span className={`state-pill state-${state}`}>
                <i className="state-dot" aria-hidden="true" />
                {STATE_LABEL[state]}
              </span>
            </div>

            <div className="stage-bottom">
              {state === 'speaking' && (
                <span className="speaking-bars" aria-label="Falando">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <div className={`caption${caption || interim ? ' is-visible' : ''}`}>
                {interim ? `“${interim}”` : caption}
              </div>
            </div>
          </div>

          <div className="controls">
            <button
              type="button"
              className={`control-btn${micEnabled ? ' is-on' : ''}`}
              onClick={toggleMic}
              title={micEnabled ? 'Desligar microfone' : 'Ligar microfone'}
            >
              {micEnabled ? '● Microfone ativo' : '○ Ativar microfone'}
            </button>
            <button
              type="button"
              className="control-btn is-danger"
              onClick={interrupt}
              disabled={state !== 'speaking'}
              title="Interromper a fala do avatar"
            >
              ■ Interromper
            </button>
            <button type="button" className="control-btn" onClick={endSession} title="Encerrar a sessão">
              Encerrar
            </button>
            <div className="controls-spacer" />
            <span className="small muted">
              {lastProvider ? (lastProvider === 'hermes' ? 'Hermes' : 'local') : '—'} ·{' '}
              {latency !== null ? `${latency} ms` : 'sem resposta ainda'}
            </span>
          </div>

          <div className="chat-log" ref={logRef}>
            {messages.length === 0 && (
              <p className="small muted">
                Nenhuma mensagem ainda. Toque em “Ativar microfone” e diga “olá” — ou use o campo de texto abaixo.
              </p>
            )}
            {messages.map((message, index) => (
              <div
                key={`${message.at}-${index}`}
                className={`bubble ${message.role === 'user' ? 'bubble-user' : 'bubble-assistant'}`}
              >
                <span>{message.content}</span>
                <span className="bubble-meta">
                  {message.role === 'user' ? 'você' : avatar.name}
                  {message.provider && ` · ${message.provider === 'hermes' ? 'Hermes' : 'modo local'}`}
                  {typeof message.latencyMs === 'number' && ` · ${message.latencyMs} ms`}
                </span>
              </div>
            ))}
            {interim && <div className="bubble bubble-user"><span className="muted">“{interim}”</span></div>}
          </div>

          <form className="chat-form" onSubmit={handleSubmit}>
            <input
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={support.stt ? 'Ou digite sua pergunta…' : 'Digite sua pergunta (voz indisponível neste navegador)'}
              aria-label="Mensagem para o avatar"
            />
            <Button type="submit" variant="primary" disabled={draft.trim() === ''}>
              Enviar
            </Button>
          </form>
        </section>

        <div className="stack">
          <Card title="Diagnóstico da sessão" subtitle="Dados reais do navegador e da API">
            <div className="list">
              <div className="list-item">
                <div className="list-item-main">
                  <strong>Microfone / reconhecimento</strong>
                  <span>Web Speech API (STT)</span>
                </div>
                <Badge tone={support.stt ? 'ok' : 'danger'}>{support.stt ? 'suportado' : 'indisponível'}</Badge>
              </div>
              <div className="list-item">
                <div className="list-item-main">
                  <strong>Síntese de voz</strong>
                  <span>Web Speech API (TTS)</span>
                </div>
                <Badge tone={support.tts ? 'ok' : 'warn'}>{support.tts ? 'suportado' : 'indisponível'}</Badge>
              </div>
              <div className="list-item">
                <div className="list-item-main">
                  <strong>Orquestrador</strong>
                  <span>{providerStatus?.hermesHost ?? 'Hermes não configurado'}</span>
                </div>
                <Badge tone={providerStatus?.mode === 'hermes' ? 'ok' : 'warn'}>
                  {providerStatus?.mode === 'hermes' ? 'Hermes' : 'local'}
                </Badge>
              </div>
              <div className="list-item">
                <div className="list-item-main">
                  <strong>Sessão</strong>
                  <span className="mono">{sessionIdRef.current?.slice(0, 8) ?? 'nova conversa'}</span>
                </div>
                <Badge>{interruptions} interrupções</Badge>
              </div>
            </div>
            <p className="small muted">
              O reconhecimento de fala do navegador exige HTTPS ou localhost e, no Chrome, usa um serviço remoto do
              próprio navegador. Nenhuma chave de API é usada no cliente.
            </p>
          </Card>

          <Card title="Como a interação funciona" subtitle="Pipeline real do MVP">
            <ol className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
              <li>Microfone → reconhecimento de fala do navegador (pt-BR).</li>
              <li>Texto → API interna <span className="mono">/api/chat</span> (memória de sessão + personalidade).</li>
              <li>Orquestrador: Hermes quando configurado, senão respondedor local determinístico.</li>
              <li>Resposta → síntese de voz do dispositivo + visemas sincronizados.</li>
              <li>Voz do usuário detectada durante a fala → interrupção imediata (barge-in).</li>
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}

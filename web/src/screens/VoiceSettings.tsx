import { useEffect, useRef, useState } from 'react';
import type { AvatarConfig, LanguageCode } from '@shared/types';
import { LANGUAGES } from '@shared/types';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, EmptyState, Notice, Segmented, SelectField, Slider } from '../ui/controls';
import { BrowserSpeaker } from '../voice/VoiceEngine';
import { estimateSpeechDuration } from '../voice/lipsync';
import { useVoices } from '../voice/useVoices';

type MicStatus = 'unknown' | 'granted' | 'denied' | 'unavailable';

export function VoiceSettings(): JSX.Element {
  const { selected, saveAvatar, setError } = useApp();
  const [draft, setDraft] = useState<AvatarConfig | null>(selected);
  const [micStatus, setMicStatus] = useState<MicStatus>('unknown');
  const [speaking, setSpeaking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const voices = useVoices(draft?.voice.language ?? 'pt-BR');
  const speakerRef = useRef<BrowserSpeaker | null>(null);
  if (!speakerRef.current) speakerRef.current = new BrowserSpeaker();
  const speaker = speakerRef.current;

  useEffect(() => {
    setDraft(selected);
  }, [selected]);

  if (!draft) {
    return (
      <Card title="Configuração de voz">
        <EmptyState title="Nenhum avatar selecionado">Selecione um avatar para ajustar a voz.</EmptyState>
      </Card>
    );
  }

  const sttSupported =
    typeof window !== 'undefined' && Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);

  const patchVoice = (patch: Partial<AvatarConfig['voice']>): void => {
    setDraft((current) => (current ? { ...current, voice: { ...current.voice, ...patch } } : current));
  };

  const testVoice = (): void => {
    const text =
      draft.voice.language === 'pt-BR'
        ? `Olá, eu sou ${draft.name}. Estou falando com a voz configurada nesta plataforma.`
        : `Hello, I am ${draft.name}. This is the configured voice for this platform.`;
    setMessage(`Reproduzindo aproximadamente ${(estimateSpeechDuration(text, draft.voice.rate) / 1000).toFixed(1)}s de áudio.`);
    setSpeaking(true);
    speaker.speak(
      text,
      {
        lang: draft.voice.language,
        voiceURI: draft.voice.voiceURI,
        rate: draft.voice.rate,
        pitch: draft.voice.pitch,
        gender: draft.voice.gender,
      },
      {
        onEnd: () => setSpeaking(false),
        onError: (error) => {
          setSpeaking(false);
          setError(`Síntese de voz falhou: ${error}`);
        },
      },
    );
  };

  const testMic = async (): Promise<void> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatus('unavailable');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMicStatus('granted');
    } catch {
      setMicStatus('denied');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Configuração de voz</h1>
          <p className="page-sub">
            O motor de voz é abstraído por provedor. O MVP usa a Web Speech API do navegador (sem chave, sem
            custo por minuto); Whisper e Piper estão previstos como adaptadores de servidor.
          </p>
        </div>
        <div className="section-actions">
          <Button
            variant="primary"
            onClick={() => {
              void saveAvatar(draft).catch((error: unknown) =>
                setError(error instanceof Error ? error.message : 'Falha ao salvar a voz.'),
              );
            }}
          >
            Salvar voz
          </Button>
        </div>
      </div>

      <div className="grid grid-2">
        <Card title="Síntese de voz" subtitle={`${voices.length} voz(es) encontradas para ${draft.voice.language}`}>
          <SelectField
            label="Idioma"
            value={draft.voice.language}
            options={LANGUAGES.map((language) => ({ value: language.code as LanguageCode, label: language.label }))}
            onChange={(value) => patchVoice({ language: value, voiceURI: null })}
          />
          <Segmented
            label="Gênero vocal"
            value={draft.voice.gender}
            options={[
              { value: 'feminine', label: 'Feminino' },
              { value: 'masculine', label: 'Masculino' },
              { value: 'neutral', label: 'Neutro' },
            ]}
            onChange={(value) => patchVoice({ gender: value })}
          />
          <SelectField
            label="Voz"
            value={draft.voice.voiceURI ?? ''}
            options={[
              { value: '', label: 'Automática (recomendada)' },
              ...voices.map((voice) => ({ value: voice.voiceURI, label: `${voice.name} (${voice.lang})` })),
            ]}
            onChange={(value) => patchVoice({ voiceURI: value === '' ? null : value })}
          />
          <Slider
            label="Velocidade"
            value={draft.voice.rate}
            min={0.5}
            max={1.8}
            step={0.02}
            onChange={(value) => patchVoice({ rate: value })}
            format={(value) => `${value.toFixed(2)}x`}
          />
          <Slider
            label="Pitch"
            value={draft.voice.pitch}
            min={0.5}
            max={1.6}
            step={0.02}
            onChange={(value) => patchVoice({ pitch: value })}
            format={(value) => value.toFixed(2)}
          />
          <div className="row">
            <Button onClick={testVoice} disabled={speaking}>
              {speaking ? 'Reproduzindo…' : 'Testar voz'}
            </Button>
            <Button variant="ghost" onClick={() => speaker.cancel()}>
              Parar
            </Button>
          </div>
          {message && <p className="small muted">{message}</p>}
          {voices.length === 0 && (
            <Notice tone="warn" title="Nenhuma voz local para este idioma">
              O navegador não expôs vozes para {draft.voice.language}. No Chrome/Edge, verifique se o idioma está
              instalado no sistema operacional.
            </Notice>
          )}
        </Card>

        <Card title="Reconhecimento de fala" subtitle="Captura de microfone e STT">
          <div className="list">
            <div className="list-item">
              <div className="list-item-main">
                <strong>API de reconhecimento</strong>
                <span>SpeechRecognition / webkitSpeechRecognition</span>
              </div>
              <Badge tone={sttSupported ? 'ok' : 'danger'}>{sttSupported ? 'disponível' : 'indisponível'}</Badge>
            </div>
            <div className="list-item">
              <div className="list-item-main">
                <strong>Permissão de microfone</strong>
                <span>Verificação real via getUserMedia</span>
              </div>
              <Badge
                tone={
                  micStatus === 'granted'
                    ? 'ok'
                    : micStatus === 'denied' || micStatus === 'unavailable'
                      ? 'danger'
                      : 'neutral'
                }
              >
                {micStatus === 'granted'
                  ? 'autorizado'
                  : micStatus === 'denied'
                    ? 'negado'
                    : micStatus === 'unavailable'
                      ? 'indisponível'
                      : 'não testado'}
              </Badge>
            </div>
            <div className="list-item">
              <div className="list-item-main">
                <strong>Idioma de escuta</strong>
                <span>{draft.voice.language}</span>
              </div>
              <Badge>{draft.voice.language === 'pt-BR' ? 'prioritário' : 'secundário'}</Badge>
            </div>
          </div>
          <Button onClick={() => void testMic()}>Testar microfone</Button>
          <p className="small muted">
            O teste solicita permissão, confirma a captura e libera o dispositivo imediatamente. Não envia áudio
            para o servidor.
          </p>
        </Card>
      </div>

      <Card title="Provedores previstos" subtitle="Arquitetura pronta para troca de motor">
        <table className="table">
          <thead>
            <tr>
              <th>Motor</th>
              <th>Tipo</th>
              <th>Estado neste MVP</th>
              <th>Licença</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Web Speech API</td>
              <td>STT + TTS no navegador</td>
              <td>
                <Badge tone="ok">em uso</Badge>
              </td>
              <td>API do navegador (sem dependência instalada)</td>
            </tr>
            <tr>
              <td>Whisper (openai-whisper / faster-whisper)</td>
              <td>STT no servidor</td>
              <td>
                <Badge tone="warn">adaptador previsto</Badge>
              </td>
              <td>MIT</td>
            </tr>
            <tr>
              <td>Piper</td>
              <td>TTS local (ONNX)</td>
              <td>
                <Badge tone="warn">adaptador previsto</Badge>
              </td>
              <td>MIT</td>
            </tr>
            <tr>
              <td>LiveKit</td>
              <td>WebRTC bidirecional</td>
              <td>
                <Badge>não implementado</Badge>
              </td>
              <td>Apache-2.0</td>
            </tr>
          </tbody>
        </table>
        <p className="small muted">
          Nenhum destes motores é apresentado como integrado antes de ser realmente conectado e testado. A
          interface <span className="mono">BrowserSpeaker</span> / <span className="mono">BrowserRecognizer</span>{' '}
          é o ponto de extensão para os adaptadores de servidor.
        </p>
      </Card>
    </>
  );
}

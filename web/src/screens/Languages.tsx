import { useEffect, useState } from 'react';
import { LANGUAGES } from '@shared/types';
import type { LanguageCode } from '@shared/types';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, Notice } from '../ui/controls';

export function Languages(): JSX.Element {
  const { selected, saveAvatar, languages, setError } = useApp();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const update = (): void => setVoices(window.speechSynthesis.getVoices());
    update();
    window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);

  const countsByPrefix = (code: string): number =>
    voices.filter((voice) => voice.lang.toLowerCase().startsWith(code.slice(0, 2).toLowerCase())).length;

  const sttSupported =
    typeof window !== 'undefined' && Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);

  const applyLanguage = (code: LanguageCode): void => {
    if (!selected) return;
    void saveAvatar({ ...selected, voice: { ...selected.voice, language: code, voiceURI: null } }).catch(
      (error: unknown) => setError(error instanceof Error ? error.message : 'Falha ao trocar o idioma.'),
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Idiomas</h1>
          <p className="page-sub">
            Português brasileiro é o idioma prioritário do MVP. A cobertura dos demais depende das vozes instaladas
            no dispositivo e do motor de reconhecimento do navegador.
          </p>
        </div>
      </div>

      <Card title="Cobertura verificada neste dispositivo" subtitle="Contagem real de vozes expostas pelo navegador">
        <table className="table">
          <thead>
            <tr>
              <th>Idioma</th>
              <th>Código</th>
              <th>Reconhecimento</th>
              <th>Vozes de síntese</th>
              <th>Avatar ativo</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(languages.length > 0 ? languages : LANGUAGES).map((language) => {
              const count = countsByPrefix(language.code);
              const isActive = selected?.voice.language === language.code;
              return (
                <tr key={language.code}>
                  <td>{language.label}</td>
                  <td className="mono">{language.code}</td>
                  <td>
                    <Badge tone={sttSupported ? 'ok' : 'danger'}>
                      {sttSupported ? 'disponível no navegador' : 'indisponível'}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone={count > 0 ? 'ok' : 'warn'}>{count} voz(es)</Badge>
                  </td>
                  <td>{isActive ? <Badge tone="accent">em uso</Badge> : <span className="muted">—</span>}</td>
                  <td>
                    <Button onClick={() => applyLanguage(language.code)} disabled={isActive || !selected}>
                      Usar
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted">
          O rótulo "disponível no navegador" indica que a API de reconhecimento existe; a qualidade do
          reconhecimento em cada idioma só pode ser confirmada com um teste real de fala.
        </p>
      </Card>

      <div className="grid-2">
        <Card title="Prioridade de implementação">
          <ol className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>Português brasileiro (pt-BR) — idioma padrão e alvo dos testes do MVP.</li>
            <li>Inglês (en-US) — suportado pela Web Speech API quando as vozes estão instaladas.</li>
            <li>Espanhol (es-ES) e francês (fr-FR) — mesma base, cobertura dependente do dispositivo.</li>
            <li>Outros idiomas — exigem adaptadores de STT/TTS de servidor (Whisper/Piper).</li>
          </ol>
        </Card>

        <Card title="Limites conhecidos">
          <Notice tone="warn" title="Voz do navegador não é portátil">
            No Chrome, a síntese e o reconhecimento usam recursos do sistema e, no caso do reconhecimento, um
            serviço remoto do próprio navegador. Em dispositivos sem as vozes instaladas, a experiência degrada —
            o motor de servidor (Piper/Whisper) resolve isso na próxima etapa.
          </Notice>
          <p className="small muted">
            O idioma escolhido é gravado no avatar e usado tanto no reconhecimento quanto na síntese e nas
            instruções de idioma enviadas ao orquestrador.
          </p>
        </Card>
      </div>
    </>
  );
}

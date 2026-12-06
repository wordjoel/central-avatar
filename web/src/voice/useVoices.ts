import { useEffect, useState } from 'react';

/** Lista as vozes de síntese disponíveis para um idioma (carregam de forma assíncrona no navegador). */
export function useVoices(lang: string): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const prefix = lang.slice(0, 2).toLowerCase();
    const update = (): void => {
      setVoices(window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith(prefix)));
    };
    update();
    window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, [lang]);

  return voices;
}

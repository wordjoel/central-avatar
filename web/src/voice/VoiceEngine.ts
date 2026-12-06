import type { LanguageCode } from '@shared/types';

export interface SpeakOptions {
  lang: LanguageCode;
  voiceURI: string | null;
  rate: number;
  pitch: number;
  gender: 'feminine' | 'masculine' | 'neutral';
}

export interface SpeakCallbacks {
  onStart?: () => void;
  onBoundary?: (charIndex: number, charLength: number) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Permissão de microfone negada pelo navegador.',
  'service-not-allowed': 'O navegador bloqueou o serviço de reconhecimento de fala.',
  'no-speech': 'Nenhuma fala detectada.',
  'audio-capture': 'Nenhum microfone disponível.',
  network: 'O serviço de reconhecimento de fala não respondeu (verifique a conexão).',
  aborted: 'Reconhecimento interrompido.',
};

export function describeSpeechError(code: string): string {
  return ERROR_MESSAGES[code] ?? `Erro de reconhecimento de fala: ${code}`;
}

/** Síntese de voz via Web Speech API (motor do dispositivo/navegador, sem chave de API). */
export class BrowserSpeaker {
  get supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  voices(lang?: string): SpeechSynthesisVoice[] {
    if (!this.supported) return [];
    const all = window.speechSynthesis.getVoices();
    if (!lang) return all;
    return all.filter((voice) => voice.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  }

  pickVoice(options: SpeakOptions): SpeechSynthesisVoice | null {
    const candidates = this.voices(options.lang);
    if (options.voiceURI) {
      const exact = candidates.find((voice) => voice.voiceURI === options.voiceURI);
      if (exact) return exact;
    }
    const genderHints =
      options.gender === 'feminine'
        ? ['female', 'fem', 'luciana', 'joana', 'maria', 'carla', 'google português do brasil']
        : options.gender === 'masculine'
          ? ['male', 'masc', 'daniel', 'antonio', 'felipe', 'ricardo']
          : [];
    for (const hint of genderHints) {
      const match = candidates.find((voice) => voice.name.toLowerCase().includes(hint));
      if (match) return match;
    }
    return candidates[0] ?? null;
  }

  speak(text: string, options: SpeakOptions, callbacks: SpeakCallbacks = {}): boolean {
    if (!this.supported || text.trim() === '') {
      callbacks.onEnd?.();
      return false;
    }
    this.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = options.lang;
    utterance.rate = options.rate;
    utterance.pitch = options.pitch;
    utterance.volume = 1;
    const voice = this.pickVoice(options);
    if (voice) utterance.voice = voice;

    utterance.onstart = () => callbacks.onStart?.();
    utterance.onboundary = (event) => callbacks.onBoundary?.(event.charIndex ?? 0, event.charLength ?? 0);
    utterance.onend = () => callbacks.onEnd?.();
    utterance.onerror = (event) => callbacks.onError?.(`falha na síntese de voz: ${event.error}`);

    window.speechSynthesis.speak(utterance);
    return true;
  }

  cancel(): void {
    if (!this.supported) return;
    window.speechSynthesis.cancel();
  }

  get isSpeaking(): boolean {
    return this.supported ? window.speechSynthesis.speaking : false;
  }
}

export interface RecognizerCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onSpeechStart?: () => void;
  onError?: (code: string, message: string) => void;
}

/** Reconhecimento de fala via Web Speech API (STT do navegador). */
export class BrowserRecognizer {
  private recognition: SpeechRecognitionLike | null = null;
  private lang = 'pt-BR';

  constructor(private readonly callbacks: RecognizerCallbacks) {
    if (typeof window === 'undefined') return;
    const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Constructor) return;
    const recognition = new Constructor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = this.lang;

    recognition.onstart = () => this.callbacks.onStart?.();
    recognition.onend = () => this.callbacks.onEnd?.();
    recognition.onspeechstart = () => this.callbacks.onSpeechStart?.();
    recognition.onerror = (event) => this.callbacks.onError?.(event.error, describeSpeechError(event.error));
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          const trimmed = transcript.trim();
          if (trimmed !== '') this.callbacks.onFinal?.(trimmed);
        } else {
          interim += transcript;
        }
      }
      if (interim.trim() !== '') this.callbacks.onInterim?.(interim.trim());
    };

    this.recognition = recognition;
  }

  get supported(): boolean {
    return this.recognition !== null;
  }

  start(lang: LanguageCode): void {
    if (!this.recognition) return;
    this.lang = lang;
    this.recognition.lang = lang;
    try {
      this.recognition.start();
    } catch {
      // start() lança se já estiver ativo — ignorado de propósito.
    }
  }

  stop(): void {
    try {
      this.recognition?.stop();
    } catch {
      /* noop */
    }
  }

  abort(): void {
    try {
      this.recognition?.abort();
    } catch {
      /* noop */
    }
  }
}

import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Síntese de voz (TTS) para o orquestrador da Fase 4 — mesmo padrão de
 * provedores da Fase 3 (fluxClient/livePortraitService):
 * - mock: WAV silencioso, identificado como mock, só dev/teste;
 * - edge: pacote Python `edge-tts` (vozes neurais Microsoft) via subprocesso;
 * - http: sidecar HTTP (services/tts/sidecar.py rodando edge-tts no Docker);
 * - disabled: padrão sem configuração — o passo de fala falha explicitamente.
 */
export interface TtsInput {
  text: string;
  voice?: string;
}

export interface TtsResult {
  /** Data URI de áudio (audio/mpeg ou audio/wav). */
  audioBase64: string;
  providerId: string;
  voice: string;
}

export interface TtsProvider {
  readonly id: string;
  synthesize(input: TtsInput): Promise<TtsResult>;
}

export interface TtsEnv {
  TTS_PROVIDER?: string;
  TTS_SERVICE_URL?: string;
  TTS_VOICE?: string;
  EDGE_TTS_PYTHON?: string;
}

export const DEFAULT_TTS_VOICE = 'pt-BR-FranciscaNeural';

function silentWavDataUri(): string {
  const sampleRate = 22_050;
  const samples = Math.floor(sampleRate * 0.5);
  const dataSize = samples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return `data:audio/wav;base64,${buffer.toString('base64')}`;
}

/** Mock de dev/teste: áudio silencioso rotulado — nunca se apresenta como voz real. */
export class MockTtsProvider implements TtsProvider {
  readonly id = 'mock';

  async synthesize(input: TtsInput): Promise<TtsResult> {
    return {
      audioBase64: silentWavDataUri(),
      providerId: this.id,
      voice: input.voice ?? DEFAULT_TTS_VOICE,
    };
  }
}

/** Voz neural real via pacote Python edge-tts instalado no host/processo. */
export class EdgeTtsProvider implements TtsProvider {
  readonly id = 'edge';

  constructor(
    private readonly pythonBin: string,
    private readonly defaultVoice: string = DEFAULT_TTS_VOICE,
  ) {}

  async synthesize(input: TtsInput): Promise<TtsResult> {
    const voice = input.voice ?? this.defaultVoice;
    const dir = await mkdtemp(path.join(tmpdir(), 'central-tts-'));
    const outFile = path.join(dir, 'fala.mp3');
    try {
      await execFileAsync(
        this.pythonBin,
        ['-m', 'edge_tts', '--voice', voice, '--text', input.text, '--write-media', outFile],
        { timeout: 60_000 },
      );
      const audio = await readFile(outFile);
      if (audio.length === 0) throw new Error('edge-tts produziu um arquivo vazio.');
      return {
        audioBase64: `data:audio/mpeg;base64,${audio.toString('base64')}`,
        providerId: this.id,
        voice,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'erro desconhecido';
      throw new Error(
        `Falha no TTS edge (${this.pythonBin} -m edge_tts): ${detail}. Verifique se o pacote edge-tts está instalado (pip install edge-tts).`,
      );
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** Sidecar HTTP de TTS (services/tts/sidecar.py) — caminho usado no Docker. */
export class HttpTtsProvider implements TtsProvider {
  readonly id = 'http';

  constructor(
    private readonly url: string,
    private readonly defaultVoice: string = DEFAULT_TTS_VOICE,
  ) {}

  async synthesize(input: TtsInput): Promise<TtsResult> {
    const voice = input.voice ?? this.defaultVoice;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input.text, voice }),
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => null)) as {
        audioBase64?: string;
        audio_base64?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(payload?.error ?? `Serviço de TTS respondeu HTTP ${response.status}.`);
      }
      const audioBase64 = payload?.audioBase64 ?? payload?.audio_base64;
      if (!audioBase64) {
        throw new Error('Serviço de TTS não retornou audioBase64/audio_base64.');
      }
      return { audioBase64, providerId: this.id, voice };
    } finally {
      clearTimeout(timer);
    }
  }
}

export class DisabledTtsProvider implements TtsProvider {
  readonly id = 'disabled';

  constructor(private readonly reason: string) {}

  async synthesize(): Promise<TtsResult> {
    throw new Error(this.reason);
  }
}

/** Seleciona o provedor de TTS por ambiente; sem configuração, honestamente desligado. */
export function createTtsProvider(env: TtsEnv): TtsProvider {
  const mode = (env.TTS_PROVIDER ?? '').trim().toLowerCase();
  const defaultVoice = (env.TTS_VOICE ?? '').trim() || DEFAULT_TTS_VOICE;
  if (mode === 'mock') return new MockTtsProvider();
  if (mode === 'edge') {
    return new EdgeTtsProvider((env.EDGE_TTS_PYTHON ?? '').trim() || 'python', defaultVoice);
  }
  if (mode === 'http') {
    if (!env.TTS_SERVICE_URL) {
      return new DisabledTtsProvider(
        'TTS_PROVIDER=http, mas TTS_SERVICE_URL não está definido no servidor (ex.: http://tts:8010/tts).',
      );
    }
    return new HttpTtsProvider(env.TTS_SERVICE_URL, defaultVoice);
  }
  return new DisabledTtsProvider(
    'Provedor de TTS não configurado: defina TTS_PROVIDER=mock|edge|http no servidor para o orquestrador sintetizar a fala.',
  );
}

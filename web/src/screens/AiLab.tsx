import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Badge, Button, Card, Notice, TextArea } from '../ui/controls';
import type { OcrResult } from '@contracts/index';

/**
 * IA Estúdio — Laboratório de IA (Fase 3).
 * Geração (FLUX), animação (lip sync) e OCR via serviços em services/.
 * O estado real do provedor aparece nas mensagens de erro do job:
 * sem provedor configurado o job falha explicitamente — nada é simulado.
 */

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

async function poll<T extends { status: string; error?: string }>(
  fetchStatus: () => Promise<T>,
  onTick: (status: T) => void,
  timeoutMs: number,
): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const current = await fetchStatus();
    onTick(current);
    if (current.status === 'completed') return current;
    if (current.status === 'failed') throw new Error(current.error ?? 'O job falhou no servidor.');
    if (Date.now() - startedAt > timeoutMs) throw new Error('Tempo limite aguardando o job de IA.');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return `${error.message} (${error.code})`;
  return error instanceof Error ? error.message : 'Erro inesperado.';
}

export function AiLab({ onPromptGenerated }: { onPromptGenerated?: (prompt: string) => void }): JSX.Element {
  const [prompt, setPrompt] = useState('Concierge de farmácia, pele realista, poros visíveis, sorriso acolhedor');
  const [reference, setReference] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState<string>('');
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [animating, setAnimating] = useState(false);
  const [animatedVideo, setAnimatedVideo] = useState<string | null>(null);
  const [animError, setAnimError] = useState<string | null>(null);

  const [ocrTexts, setOcrTexts] = useState<OcrResult[] | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function handleGenerate(): Promise<void> {
    setGenError(null);
    setGeneratedImage(null);
    setGenerating(true);
    setGenStatus('Enfileirando…');
    try {
      const job = await api.ai.generateAvatar({
        prompt,
        reference: reference ?? undefined,
        saveAsAvatar: true,
      });
      const done = await poll(
        () => api.ai.generationStatus(job.jobId),
        (current) => {
          if (mountedRef.current) setGenStatus(current.status);
        },
        180_000,
      );
      if (!mountedRef.current) return;
      setGeneratedImage(done.imageUrl ?? null);
      setGenStatus('concluído');
    } catch (error) {
      if (mountedRef.current) setGenError(errorText(error));
    } finally {
      if (mountedRef.current) setGenerating(false);
    }
  }

  async function handleAnimate(): Promise<void> {
    setAnimError(null);
    setAnimatedVideo(null);
    if (!audioBase64) {
      setAnimError('Envie um arquivo de áudio primeiro.');
      return;
    }
    if (!generatedImage) {
      setAnimError('Gere um avatar primeiro — a animação usa a imagem gerada como base.');
      return;
    }
    setAnimating(true);
    try {
      const job = await api.ai.animateLipSync({ audioBase64, imageUrl: generatedImage });
      const done = await poll(() => api.ai.animationStatus(job.jobId), () => undefined, 240_000);
      if (!mountedRef.current) return;
      setAnimatedVideo(done.videoUrl ?? null);
    } catch (error) {
      if (mountedRef.current) setAnimError(errorText(error));
    } finally {
      if (mountedRef.current) setAnimating(false);
    }
  }

  async function handleOcr(file: File | null): Promise<void> {
    if (!file) return;
    setOcrError(null);
    setOcrTexts(null);
    setCopied(false);
    setOcrBusy(true);
    try {
      const imageBase64 = await fileToDataUrl(file);
      const result = await api.ai.ocr({ imageBase64 });
      if (!mountedRef.current) return;
      setOcrTexts(result.texts);
    } catch (error) {
      if (mountedRef.current) setOcrError(errorText(error));
    } finally {
      if (mountedRef.current) setOcrBusy(false);
    }
  }

  async function copyOcrToPrompt(): Promise<void> {
    if (!ocrTexts) return;
    const text = ocrTexts.map((entry) => entry.text).join(' ');
    setPrompt(text);
    onPromptGenerated?.(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <Card title="Laboratório de IA — Geração (FLUX)" subtitle="services/generation · job assíncrono com polling de 2s">
        <TextArea label="Prompt" value={prompt} onChange={setPrompt} rows={3} />
        <label className="field">
          <span className="field-label">Imagem de referência (opcional)</span>
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (file) void fileToDataUrl(file).then(setReference);
            }}
          />
        </label>
        {reference && <Badge tone="ok">referência carregada</Badge>}
        <Button variant="primary" onClick={() => void handleGenerate()} disabled={generating || !prompt.trim()}>
          {generating ? 'Gerando avatar ultra-realista…' : 'Gerar Avatar'}
        </Button>
        {generating && (
          <p className="muted small" aria-live="polite">
            Gerando avatar ultra-realista… (status: {genStatus || 'processando'})
          </p>
        )}
        {genError && (
          <Notice tone="warn" title="Geração indisponível/falhou">
            {genError}
          </Notice>
        )}
        {generatedImage && (
          <figure>
            <img src={generatedImage} alt="Avatar gerado" style={{ width: '100%', borderRadius: 12 }} />
            <figcaption className="muted small">Resultado do job — salvo como avatar no servidor.</figcaption>
          </figure>
        )}
      </Card>

      <Card title="Laboratório de IA — Animação (lip sync)" subtitle="services/animation · FasterLivePortrait/MuseTalk via serviço HTTP">
        <label className="field">
          <span className="field-label">Áudio (WAV/MP3)</span>
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (file) void fileToDataUrl(file).then(setAudioBase64);
            }}
          />
        </label>
        {audioBase64 && <Badge tone="ok">áudio carregado</Badge>}
        <Button variant="secondary" onClick={() => void handleAnimate()} disabled={animating || !audioBase64}>
          {animating ? 'Animando…' : 'Animar (Lip Sync)'}
        </Button>
        {animError && (
          <Notice tone="warn" title="Animação indisponível/falhou">
            {animError}
          </Notice>
        )}
        {animatedVideo && (
          <video src={animatedVideo} controls autoPlay loop style={{ width: '100%', borderRadius: 12 }} />
        )}
      </Card>

      <Card title="Laboratório de IA — Visão (OCR)" subtitle="services/vision · RapidOCR via sidecar HTTP">
        <label className="field">
          <span className="field-label">Imagem de produto/receita</span>
          <input type="file" accept="image/*" onChange={(event) => void handleOcr(event.target.files?.[0] ?? null)} />
        </label>
        {ocrBusy && <p className="muted small">Lendo texto da imagem…</p>}
        {ocrError && (
          <Notice tone="warn" title="OCR indisponível/falhou">
            {ocrError}
          </Notice>
        )}
        {ocrTexts && (
          <div>
            <ul>
              {ocrTexts.map((entry, index) => (
                <li key={index}>
                  {entry.text} <span className="muted small">({Math.round(entry.confidence * 100)}%)</span>
                </li>
              ))}
            </ul>
            <Button variant="ghost" onClick={() => void copyOcrToPrompt()}>
              {copied ? 'Copiado para o prompt ✓' : 'Copiar para Prompt'}
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}

import type { OcrResult } from '../../../packages/api-contracts/src/index';

export interface OcrProvider {
  readonly id: string;
  recognize(imageBase64: string): Promise<OcrResult[]>;
}

export const OCR_TIMEOUT_MS = 30_000;

/**
 * Provedor mock p/ dev/testes: devolve um resultado vazio rotulado.
 * Nunca inventa texto como se fosse OCR real.
 */
export class MockOcrProvider implements OcrProvider {
  readonly id = 'mock';

  async recognize(_imageBase64: string): Promise<OcrResult[]> {
    return [{ text: '(mock) nenhum texto — provedor de OCR não é o RapidOCR real', confidence: 0, bbox: [0, 0, 0, 0] }];
  }
}

/**
 * Sidecar HTTP do RapidOCR (serviço avulso, ver services/vision/rapidocr_sidecar.py).
 * Contrato: POST {image_base64} → {texts: [{text, confidence, bbox:[x,y,w,h]}]}.
 */
export class HttpOcrProvider implements OcrProvider {
  readonly id = 'http';

  constructor(private readonly url: string) {}

  async recognize(imageBase64: string): Promise<OcrResult[]> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: imageBase64 }),
      signal: AbortSignal.timeout(OCR_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Serviço de OCR falhou (HTTP ${response.status}).`);
    const payload = (await response.json()) as { texts?: OcrResult[] };
    if (!Array.isArray(payload.texts)) throw new Error('Serviço de OCR não retornou texts[].');
    return payload.texts;
  }
}

export class DisabledOcrProvider implements OcrProvider {
  readonly id = 'disabled';

  constructor(private readonly reason: string) {}

  async recognize(_imageBase64: string): Promise<OcrResult[]> {
    throw new Error(this.reason);
  }
}

export interface OcrEnv {
  OCR_PROVIDER?: string;
  OCR_SERVICE_URL?: string;
}

export function createOcrProvider(env: OcrEnv): OcrProvider {
  const mode = (env.OCR_PROVIDER ?? '').trim().toLowerCase();
  if (mode === 'mock') return new MockOcrProvider();
  if (mode === 'http') {
    if (!env.OCR_SERVICE_URL) {
      return new DisabledOcrProvider('OCR_PROVIDER=http, mas OCR_SERVICE_URL não está definido no servidor.');
    }
    return new HttpOcrProvider(env.OCR_SERVICE_URL);
  }
  return new DisabledOcrProvider(
    'Provedor de OCR não configurado: defina OCR_PROVIDER=mock|http no servidor (RapidOCR roda como sidecar HTTP).',
  );
}

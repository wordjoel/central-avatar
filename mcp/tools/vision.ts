import { apiJson, createInternalApiClient, type InternalApiClient } from './client';

export interface ReadProductLabelInput {
  image_base64: string;
}

export interface ReadProductLabelResult {
  text: string;
  count: number;
  texts: Array<{
    text: string;
    confidence: number;
    bbox: [number, number, number, number];
  }>;
}

interface OcrResponseBody {
  texts: ReadProductLabelResult['texts'];
}

/**
 * Extrai texto de uma imagem (embalagem de remédio, receita, rótulo) via
 * serviço de visão/OCR (Fase 3). Retorna os textos com confiança e o texto
 * completo reunido. Sem OCR real configurado o servidor responde 503 —
 * o erro é propagado, nenhum texto é inventado.
 */
export async function readProductLabel(
  input: ReadProductLabelInput,
  client: InternalApiClient = createInternalApiClient(),
): Promise<ReadProductLabelResult> {
  if (!input.image_base64?.trim()) {
    throw new Error('image_base64 vazio: envie a imagem (data URI ou base64 cru) para leitura.');
  }
  const result = await apiJson<OcrResponseBody>(client, 'POST', '/vision/ocr', {
    imageBase64: input.image_base64,
  });
  return {
    text: result.texts.map((entry) => entry.text).join('\n'),
    count: result.texts.length,
    texts: result.texts,
  };
}

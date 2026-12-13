#!/usr/bin/env bash
# Baixa os pesos do FLUX.1-schnell para ./models/flux (Fase 4).
#
# Uso:  bash scripts/download-models.sh [destino]   (padrão: ./models/flux)
#
# AVISOS HONESTOS antes de rodar:
# - Tamanho: ~24 GB em disco (transformer fp16 de 12B parâmetros).
# - Inferência fp16: ~24 GB de RAM com CPU offload, ou GPU com >=16 GB de VRAM.
#   Em GPU de 6 GB (ex.: GTX 1660 Ti) o fp16 NÃO cabe — use quantização
#   (BNB 4-bit/GGUF via ComfyUI) ou um provedor remoto (HF_TOKEN).
# - Driver: torch+cu121 da imagem do sidecar exige driver NVIDIA >=535.
# - Licença: FLUX.1-schnell é Apache-2.0 (uso comercial permitido);
#   confirme os termos vigentes em black-forest-labs/FLUX.1-schnell.
set -euo pipefail

DEST="${1:-./models/flux}"
mkdir -p "$DEST"

if ! command -v huggingface-cli >/dev/null 2>&1; then
  echo "[download-models] huggingface-cli não encontrado — instalando huggingface_hub..."
  python3 -m pip install --user -q huggingface_hub || python -m pip install --user -q huggingface_hub
fi

echo "[download-models] Baixando black-forest-labs/FLUX.1-schnell -> $DEST (isto leva tempo)..."
huggingface-cli download black-forest-labs/FLUX.1-schnell --local-dir "$DEST"

echo "[download-models] Concluído. Tamanho ocupado:"
du -sh "$DEST" || true
echo "[download-models] Suba o sidecar com: docker compose --profile gpu up -d flux worker"
echo "[download-models] E configure: GENERATION_PROVIDER=sidecar GENERATION_SERVICE_URL=http://flux:8188/generate"

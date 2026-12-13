# Sidecar FLUX local (Fase 4, profile `gpu` no compose) — NÃO entra no build padrão.
# Requer: GPU NVIDIA com driver moderno (>=535; torch cu121) OU CPU offload com
# >=32 GB de RAM. Os pesos (~24 GB) vão para ./models/flux via scripts/download-models.sh.
FROM python:3.11-slim

WORKDIR /app
RUN pip install --no-cache-dir \
    torch==2.4.1+cu121 \
    --index-url https://download.pytorch.org/whl/cu121 \
 && pip install --no-cache-dir \
    diffusers==0.30.3 \
    transformers \
    accelerate \
    safetensors \
    sentencepiece \
    pillow

COPY services/generation/flux_sidecar.py /app/flux_sidecar.py

EXPOSE 8188
CMD ["python", "flux_sidecar.py"]

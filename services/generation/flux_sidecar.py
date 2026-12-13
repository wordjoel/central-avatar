#!/usr/bin/env python3
"""Sidecar local de geração FLUX.1-schnell (Fase 4) — diffusers em Python.

Roda atrás do serviço `flux` do compose (profile `gpu`) e expõe:
  GET  /health    -> {status, model_loaded, model_path}
  POST /generate  -> {image_url: data:image/png;base64,...}

O worker Node chama esta API via GENERATION_PROVIDER=sidecar +
GENERATION_SERVICE_URL=http://flux:8188/generate (fluxClient.ts).

Honestidade operacional: sem torch/diffusers instalados ou sem pesos em
FLUX_MODEL_PATH, responde 503 `flux_unavailable` com o motivo — nunca
inventa uma imagem. Requisitos dos pesos fp16 do FLUX.1-schnell:
~24 GB em disco, ~24 GB de RAM com CPU offload (ou >=16 GB de VRAM).
Driver NVIDIA moderno (>=535 / CUDA 12.x) para torch+cu121.

Configuração por ambiente:
  FLUX_MODEL_PATH  caminho dos pesos (padrão /models/flux)
  FLUX_DEVICE      auto|cuda|cpu (padrão auto)
  FLUX_OFFLOAD     1|0 — enable_model_cpu_offload (padrão 1)
  FLUX_STEPS       passos padrão (padrão 4, recomendado p/ schnell)
  PORT             porta HTTP (padrão 8188)
"""
import base64
import io
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL_PATH = os.environ.get("FLUX_MODEL_PATH", "/models/flux")
DEVICE = os.environ.get("FLUX_DEVICE", "auto")
OFFLOAD = os.environ.get("FLUX_OFFLOAD", "1") == "1"
DEFAULT_STEPS = int(os.environ.get("FLUX_STEPS", "4"))
PORT = int(os.environ.get("PORT", "8188"))

_lock = threading.Lock()
_pipe = None
_pipe_error = None


def _unavailable(detail):
    return {"error": "flux_unavailable", "detail": detail}


def load_pipeline():
    global _pipe, _pipe_error
    if _pipe is not None or _pipe_error is not None:
        return _pipe, _pipe_error
    try:
        import torch
        from diffusers import FluxPipeline
    except Exception as exc:  # torch/diffusers ausentes nesta imagem
        _pipe_error = f"torch/diffusers não disponíveis: {exc}"
        return None, _pipe_error
    if not os.path.isdir(MODEL_PATH) or not os.listdir(MODEL_PATH):
        _pipe_error = (
            f"pesos não encontrados em {MODEL_PATH} — rode scripts/download-models.sh "
            "(FLUX.1-schnell, ~24 GB) antes de gerar."
        )
        return None, _pipe_error
    try:
        dtype = torch.float16
        if OFFLOAD:
            pipe = FluxPipeline.from_pretrained(MODEL_PATH, torch_dtype=dtype)
            pipe.enable_model_cpu_offload()
            if DEVICE == "cuda":
                pipe.to("cuda")
        else:
            device = "cuda" if (DEVICE == "cuda" or (DEVICE == "auto" and torch.cuda.is_available())) else "cpu"
            pipe = FluxPipeline.from_pretrained(MODEL_PATH, torch_dtype=dtype).to(device)
        _pipe = pipe
        return _pipe, None
    except Exception as exc:
        _pipe_error = f"falha ao carregar o modelo: {exc}"
        return None, _pipe_error


def generate(payload):
    pipe, error = load_pipeline()
    if error:
        return 503, _unavailable(error)
    prompt = str(payload.get("prompt", "")).strip()
    if not prompt:
        return 400, {"error": "invalid_prompt", "detail": "prompt vazio."}
    width = int(payload.get("width", 1024))
    height = int(payload.get("height", 1024))
    steps = int(payload.get("num_inference_steps", DEFAULT_STEPS))
    guidance = float(payload.get("guidance_scale", 0.0))
    with _lock:  # uma inferência por vez: a GPU deste host é pequena
        image = pipe(
            prompt=prompt,
            width=width,
            height=height,
            num_inference_steps=steps,
            guidance_scale=guidance,
        ).images[0]
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return 200, {
        "image_url": f"data:image/png;base64,{b64}",
        "image_base64": b64,
        "model_path": MODEL_PATH,
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # log enxuto no stdout do container
        print(f"[flux-sidecar] {fmt % args}", flush=True)

    def _json(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            _, error = load_pipeline() if _pipe is not None else (None, _pipe_error)
            self._json(200, {
                "status": "ok",
                "model_loaded": _pipe is not None,
                "model_path": MODEL_PATH,
                "error": error,
            })
        else:
            self._json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path != "/generate":
            self._json(404, {"error": "not_found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        except Exception:
            self._json(400, {"error": "invalid_json"})
            return
        try:
            status, body = generate(payload)
        except Exception as exc:
            status, body = 500, {"error": "flux_failed", "detail": str(exc)}
        self._json(status, body)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"[flux-sidecar] ouvindo :{PORT} (modelo={MODEL_PATH}, offload={OFFLOAD})", flush=True)
    server.serve_forever()

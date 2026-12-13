#!/usr/bin/env python3
"""Sidecar HTTP de TTS (Fase 4) — voz neural via pacote edge-tts.

Expõe:
  GET  /health -> {status}
  POST /tts    -> {audio_base64: data:audio/mpeg;base64,...}

Body: {"text": "...", "voice": "pt-BR-FranciscaNeural"} (voice opcional).
Sem o pacote edge-tts instalado, responde 503 tts_unavailable — o
orquestrador propaga o erro; nenhum áudio é simulado neste caminho
(o mock explícito existe apenas no provedor Node de dev/teste).

Porta por PORT (padrão 8010).
"""
import asyncio
import base64
import json
import os
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8010"))
DEFAULT_VOICE = "pt-BR-FranciscaNeural"


def synthesize(text, voice):
    import edge_tts  # ImportError vira 503 no handler

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        out_path = tmp.name
    try:
        asyncio.run(edge_tts.Communicate(text, voice).save(out_path))
        with open(out_path, "rb") as fh:
            audio = fh.read()
    finally:
        try:
            os.unlink(out_path)
        except OSError:
            pass
    if not audio:
        raise RuntimeError("edge-tts produziu um arquivo vazio.")
    return "data:audio/mpeg;base64," + base64.b64encode(audio).decode("ascii")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[tts-sidecar] {fmt % args}", flush=True)

    def _json(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"status": "ok", "service": "tts-edge"})
        else:
            self._json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path != "/tts":
            self._json(404, {"error": "not_found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        except Exception:
            self._json(400, {"error": "invalid_json"})
            return
        text = str(payload.get("text", "")).strip()
        if not text:
            self._json(400, {"error": "invalid_text", "detail": "text vazio."})
            return
        voice = str(payload.get("voice") or DEFAULT_VOICE)
        try:
            audio_base64 = synthesize(text, voice)
        except ImportError as exc:
            self._json(503, {"error": "tts_unavailable", "detail": f"pacote edge-tts ausente: {exc}"})
            return
        except Exception as exc:
            self._json(502, {"error": "tts_failed", "detail": str(exc)})
            return
        self._json(200, {"audio_base64": audio_base64, "audioBase64": audio_base64, "voice": voice})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"[tts-sidecar] ouvindo :{PORT}", flush=True)
    server.serve_forever()

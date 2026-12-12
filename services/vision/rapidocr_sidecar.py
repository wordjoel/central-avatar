"""
Sidecar opcional do RapidOCR para o Central ON Avatar (Fase 3).

Contrato HTTP (stdlib apenas, sem frameworks):
  POST /ocr  {"image_base64": "<base64 ou data:image/...>"}
  -> {"texts": [{"text": "...", "confidence": 0.98, "bbox": [x, y, w, h]}]}

Requer: pip install rapidocr-onnxruntime
Uso:    OCR_PORT=8091 python services/vision/rapidocr_sidecar.py
        e no servidor principal: OCR_PROVIDER=http OCR_SERVICE_URL=http://host:8091/ocr

Se o pacote não estiver instalado, responde 503 com o motivo (nunca inventa texto).
"""
import base64
import binascii
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def _engine():
    try:
        from rapidocr_onnxruntime import RapidOCR
    except ImportError:
        return None
    return RapidOCR()


ENGINE = _engine()


def _decode(image_base64: str) -> bytes:
    raw = image_base64.split(",", 1)[1] if image_base64.startswith("data:") else image_base64
    return base64.b64decode(raw, validate=True)


def recognize(image_base64: str):
    if ENGINE is None:
        raise RuntimeError("rapidocr-onnxruntime não instalado no sidecar")
    image_bytes = _decode(image_base64)
    result, _elapsed = ENGINE(image_bytes)
    texts = []
    for box, text, confidence in result or []:
        xs = [point[0] for point in box]
        ys = [point[1] for point in box]
        texts.append({
            "text": text,
            "confidence": float(confidence),
            "bbox": [int(min(xs)), int(min(ys)), int(max(xs) - min(xs)), int(max(ys) - min(ys))],
        })
    return texts


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path.rstrip("/") != "/ocr":
            self._send(404, {"error": "not_found"})
            return
        if ENGINE is None:
            self._send(503, {"error": "ocr_unavailable", "message": "rapidocr-onnxruntime não instalado no sidecar"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            image_base64 = body.get("image_base64") or body.get("imageBase64") or ""
            if not image_base64:
                self._send(400, {"error": "invalid_request", "message": "image_base64 é obrigatório"})
                return
            self._send(200, {"texts": recognize(image_base64)})
        except (binascii.Error, ValueError, json.JSONDecodeError) as exc:
            self._send(400, {"error": "invalid_request", "message": str(exc)})
        except Exception as exc:  # noqa: BLE001 - sidecar devolve erro estruturado
            self._send(500, {"error": "ocr_failed", "message": str(exc)})

    def _send(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("OCR_PORT", "8091"))
    print(f"RapidOCR sidecar em :{port} (engine={'ok' if ENGINE else 'ausente'})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()

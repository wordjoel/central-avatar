"""Benchmark do Piper (ONNX/VITS, CPU).

Mede tempo de síntese, duração do áudio e, como o Piper sintetiza em blocos,
o tempo até o primeiro bloco de áudio (latência de streaming real).

Uso:
  python scripts/voice-benchmark/run_piper.py \
      --model /tmp/tts/models/pt_BR-faber-medium.onnx \
      --voice faber --lang pt-BR --license CC0
"""

from __future__ import annotations

import argparse
import time

import numpy as np
from piper import PiperVoice

from common import EngineRun, load_phrases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, help="caminho do .onnx")
    parser.add_argument("--config", default=None, help="caminho do .onnx.json (padrão: ao lado do modelo)")
    parser.add_argument("--voice", required=True)
    parser.add_argument("--lang", required=True, help="pt-BR, en-US, es-ES, fr-FR")
    parser.add_argument("--license", default="ver MODEL_CARD da voz")
    parser.add_argument("--phrases", default="all", help="all | pt | en | es | fr")
    args = parser.parse_args()

    voice = PiperVoice.load(args.model, config_path=args.config)
    sample_rate = voice.config.sample_rate

    run = EngineRun(engine="piper", voice=args.voice, license=args.license)
    first_chunk_ms: list[float] = []

    def synth(text: str) -> tuple[np.ndarray, int]:
        chunks: list[np.ndarray] = []
        started = time.perf_counter()
        for index, chunk in enumerate(voice.synthesize(text)):
            if index == 0:
                first_chunk_ms.append((time.perf_counter() - started) * 1000)
            chunks.append(np.frombuffer(chunk.audio_int16_bytes, dtype=np.int16).astype(np.float32) / 32768.0)
        if not chunks:
            return np.zeros(1, dtype=np.float32), sample_rate
        return np.concatenate(chunks), sample_rate

    print(f"Piper · voz {args.voice} · {sample_rate} Hz")
    for phrase in load_phrases():
        if args.phrases == "pt" and phrase["lang"] != "pt-BR":
            continue
        if args.phrases not in ("all", "pt") and not phrase["lang"].lower().startswith(args.phrases):
            continue
        before = len(first_chunk_ms)
        run.measure(phrase, synth)
        if len(first_chunk_ms) > before:
            run.results[-1]["first_chunk_ms"] = round(first_chunk_ms[-1], 1)

    extra = {
        "model": args.model,
        "first_chunk_ms_mean": round(sum(first_chunk_ms) / max(1, len(first_chunk_ms)), 1),
        "streaming": "blocos (latência do primeiro bloco medida)",
    }
    run.write(extra)


if __name__ == "__main__":
    main()

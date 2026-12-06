"""Benchmark do Kokoro-82M (ONNX, CPU) via kokoro-onnx.

O Kokoro devolve o áudio inteiro de uma vez (sem streaming na API `create`),
então só o tempo total é medido — nada de latência de primeiro bloco inventada.

Uso:
  python scripts/voice-benchmark/run_kokoro.py \
      --model /tmp/tts/models/kokoro-v1.0.onnx \
      --voices /tmp/tts/models/voices-v1.0.bin \
      --voice pf_dora --lang pt-br
"""

from __future__ import annotations

import argparse

import numpy as np
from kokoro_onnx import Kokoro

from common import EngineRun, load_phrases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--voices", required=True)
    parser.add_argument("--voice", required=True, help="pf_dora, pm_alex, pm_santa, af_heart, ef_dora, ff_siwis…")
    parser.add_argument("--lang", required=True, help="pt-br, en-us, es, fr-fr")
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--license", default="Apache-2.0 (pesos)")
    parser.add_argument("--phrases", default="all")
    args = parser.parse_args()

    kokoro = Kokoro(args.model, args.voices)

    run = EngineRun(engine="kokoro", voice=args.voice, license=args.license)

    def synth(text: str) -> tuple[np.ndarray, int]:
        samples, sample_rate = kokoro.create(text, voice=args.voice, speed=args.speed, lang=args.lang)
        return samples, sample_rate

    print(f"Kokoro · voz {args.voice} · {args.lang} · speed {args.speed}")
    for phrase in load_phrases():
        if args.phrases == "pt" and phrase["lang"] != "pt-BR":
            continue
        if args.phrases not in ("all", "pt") and not phrase["lang"].lower().startswith(args.phrases):
            continue
        run.measure(phrase, synth)

    run.write({"model": args.model, "streaming": "não exposto pela API usada", "speed": args.speed})


if __name__ == "__main__":
    main()

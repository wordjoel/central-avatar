"""Benchmark do Qwen3-TTS (0.6B / 1.7B) — CustomVoice ou clone por amostra.

Requer `pip install qwen-tts` e os pesos baixados do Hugging Face (Apache-2.0).
Em CPU o modelo carrega em float32 (bf16 costuma ser mais lento em CPU); em GPU
use `--dtype bfloat16`.

Uso (CustomVoice, CPU):
  python scripts/voice-benchmark/run_qwen.py \
      --model /tmp/tts/qwen/model --speaker Serena --lang Portuguese \
      --instruct "Fale em português do Brasil, com tom acolhedor e natural." --phrases pt

Uso (clone por amostra, checkpoint Base):
  python scripts/voice-benchmark/run_qwen.py --model .../Qwen3-TTS-12Hz-0.6B-Base \
      --ref-audio /caminho/amostra.wav --ref-text "transcrição exata da amostra" --phrases pt
"""

from __future__ import annotations

import argparse
import os
import time

import numpy as np

from common import EngineRun, load_phrases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, help="diretório local do checkpoint")
    parser.add_argument("--tokenizer", default=None, help="diretório do tokenizer 12Hz, se separado")
    parser.add_argument("--dtype", default="float32", choices=["float32", "bfloat16"])
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--speaker", default="Serena")
    parser.add_argument("--lang", default="Portuguese")
    parser.add_argument("--instruct", default="Speak in a warm, natural tone.")
    parser.add_argument("--ref-audio", default=None, help="ativa o modo clone por amostra")
    parser.add_argument("--ref-text", default=None)
    parser.add_argument("--phrases", default="pt")
    parser.add_argument("--only", default=None, help="mede só a frase com este id (teste rápido)")
    args = parser.parse_args()

    import torch
    import soundfile as sf  # noqa: F401  (usado pelo common)
    from qwen_tts import Qwen3TTSModel

    dtype = torch.float32 if args.dtype == "float32" else torch.bfloat16
    print(f"Carregando {args.model} ({args.dtype}, {args.device})…")
    load_started = time.perf_counter()
    model = Qwen3TTSModel.from_pretrained(args.model, device_map=args.device, dtype=dtype)
    load_seconds = time.perf_counter() - load_started
    print(f"  carregado em {load_seconds:.1f}s")

    run = EngineRun(
        engine="qwen3-tts",
        voice=args.speaker if not args.ref_audio else f"clone:{os.path.basename(args.ref_audio)}",
        license="Apache-2.0",
    )

    def synth(text: str) -> tuple[np.ndarray, int]:
        if args.ref_audio:
            wavs, sr = model.generate_voice_clone(
                text=text,
                language=args.lang,
                ref_audio=args.ref_audio,
                ref_text=args.ref_text or "",
            )
        else:
            wavs, sr = model.generate_custom_voice(
                text=text,
                language=args.lang,
                speaker=args.speaker,
                instruct=args.instruct,
            )
        return np.asarray(wavs[0], dtype=np.float32), sr

    for phrase in load_phrases():
        if args.phrases == "pt" and phrase["lang"] != "pt-BR":
            continue
        if args.phrases not in ("all", "pt") and not phrase["lang"].lower().startswith(args.phrases):
            continue
        if args.only and phrase["id"] != args.only:
            continue
        run.measure(phrase, synth)

    run.write(
        {
            "model": args.model,
            "dtype": args.dtype,
            "device": args.device,
            "load_seconds": round(load_seconds, 1),
            "speaker": None if args.ref_audio else args.speaker,
            "instruct": None if args.ref_audio else args.instruct,
            "streaming": "modelo suporta streaming; esta medição usa a API de geração completa",
        }
    )


if __name__ == "__main__":
    main()

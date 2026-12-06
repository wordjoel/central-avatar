"""Benchmark do MOSS-TTS-Nano (ONNX Runtime, CPU) — família MOSS-TTS.

O Nano é a variante de 0,1 B pensada para CPU. Roda **sem PyTorch na inferência**
(apenas ONNX Runtime), mas o script upstream ainda importa torch no runtime; por
isso este runner usa o mesmo interpretador que tem torch instalado.

O modelo é carregado UMA vez e todas as frases passam por ele — é isso que dá
números comparáveis aos outros motores, sem inflar o tempo com o carregamento.

Uso:
  python scripts/voice-benchmark/run_moss.py \
      --repo-dir /tmp/tts/MOSS-TTS-Nano --voice Junhao --phrases pt
  # clone por amostra (a amostra precisa ser áudio próprio/licenciado):
  python scripts/voice-benchmark/run_moss.py --repo-dir ... \
      --ref-audio artifacts/voice-benchmark/piper/faber/p01_acolhimento.wav
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np

from common import EngineRun, load_phrases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-dir", required=True, help="clone de OpenMOSS/MOSS-TTS-Nano")
    parser.add_argument("--model-dir", default=None, help="diretório browser_onnx (padrão: auto-download)")
    parser.add_argument("--voice", default="Junhao")
    parser.add_argument("--ref-audio", default=None)
    parser.add_argument("--ref-text", default="")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--phrases", default="pt")
    args = parser.parse_args()

    sys.path.insert(0, str(Path(args.repo_dir).resolve()))
    from onnx_tts_runtime import OnnxTtsRuntime  # type: ignore[import-not-found]

    runtime = OnnxTtsRuntime(model_dir=args.model_dir, thread_count=args.threads)
    sample_rate = int(runtime.codec_meta["codec_config"]["sample_rate"])

    label = args.voice if not args.ref_audio else f"clone:{Path(args.ref_audio).stem}"
    run = EngineRun(engine="moss-tts-nano", voice=label, license="Apache-2.0")

    def synth(text: str) -> tuple[np.ndarray, int]:
        result = runtime.synthesize(
            text=text,
            voice=None if args.ref_audio else args.voice,
            prompt_audio_path=args.ref_audio,
            streaming=True,
            enable_wetext=False,
        )
        waveform = np.asarray(result["waveform"], dtype=np.float32)
        return waveform, int(result["sample_rate"] or sample_rate)

    print(f"MOSS-TTS-Nano · {label} · {sample_rate} Hz")
    for phrase in load_phrases():
        if args.phrases == "pt" and phrase["lang"] != "pt-BR":
            continue
        if args.phrases not in ("all", "pt") and not phrase["lang"].lower().startswith(args.phrases):
            continue
        run.measure(phrase, synth)

    run.write(
        {
            "model": "MOSS-TTS-Nano-100M ONNX",
            "streaming": "decodificação em streaming habilitada no runtime",
            "threads": args.threads,
            "reference_audio": args.ref_audio,
        }
    )


if __name__ == "__main__":
    main()

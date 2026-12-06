"""Utilitários compartilhados do benchmark de vozes.

Nada aqui é específico de um motor: só leitura do roteiro, gravação de WAV e
registro das medições reais (tempo de síntese, duração do áudio, RTF).

RTF (real-time factor) = tempo de síntese / duração do áudio.
RTF < 1 significa que o motor sintetiza mais rápido do que a fala reproduz.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
PHRASES_PATH = Path(__file__).with_name("phrases.json")
OUTPUT_ROOT = ROOT / "artifacts" / "voice-benchmark"


def load_phrases() -> list[dict[str, Any]]:
    return json.loads(PHRASES_PATH.read_text(encoding="utf-8"))["phrases"]


def phrase_for(phrase_id: str) -> dict[str, Any]:
    for phrase in load_phrases():
        if phrase["id"] == phrase_id:
            return phrase
    raise KeyError(phrase_id)


@dataclass
class EngineRun:
    engine: str
    voice: str
    license: str
    results: list[dict[str, Any]] = field(default_factory=list)

    def output_dir(self) -> Path:
        directory = OUTPUT_ROOT / self.engine / self.voice
        directory.mkdir(parents=True, exist_ok=True)
        return directory

    def measure(self, phrase: dict[str, Any], synthesize: Callable[[str], tuple[np.ndarray, int]],
                notes: str = "") -> dict[str, Any]:
        """Sintetiza uma frase uma vez, medindo tempo de parede e duração do áudio."""
        directory = self.output_dir()
        audio_path = directory / f"{phrase['id']}.wav"

        started = time.perf_counter()
        samples, sample_rate = synthesize(phrase["text"])
        elapsed = time.perf_counter() - started

        samples = np.asarray(samples, dtype=np.float32)
        if samples.ndim > 1:
            samples = samples.mean(axis=1)
        peak = float(np.max(np.abs(samples))) if samples.size else 0.0
        if peak > 0:
            samples = samples / max(1.0, peak)
        sf.write(audio_path, samples, sample_rate, subtype="PCM_16")

        duration = samples.size / sample_rate if sample_rate else 0.0
        result = {
            "phrase": phrase["id"],
            "lang": phrase["lang"],
            "chars": len(phrase["text"]),
            "wall_ms": round(elapsed * 1000, 1),
            "audio_s": round(duration, 3),
            "rtf": round(elapsed / duration, 3) if duration else None,
            "chars_per_s": round(len(phrase["text"]) / elapsed, 1) if elapsed else None,
            "sample_rate": sample_rate,
            "peak": round(peak, 4),
            "file": str(audio_path.relative_to(ROOT)),
            "notes": notes,
        }
        self.results.append(result)
        print(
            f"  {phrase['id']:<22} {elapsed*1000:7.0f} ms  áudio {duration:5.2f}s  "
            f"RTF {result['rtf']}  {result['chars_per_s']} car/s"
        )
        return result

    def write(self, extra: dict[str, Any] | None = None) -> Path:
        directory = self.output_dir()
        durations = [item["audio_s"] for item in self.results]
        walls = [item["wall_ms"] for item in self.results]
        summary = {
            "engine": self.engine,
            "voice": self.voice,
            "license": self.license,
            "phrases": len(self.results),
            "audio_total_s": round(sum(durations), 3),
            "wall_total_ms": round(sum(walls), 1),
            "rtf_mean": round(
                sum(item["rtf"] for item in self.results if item["rtf"]) / max(1, len(self.results)), 3
            ),
            "wall_ms_mean": round(sum(walls) / max(1, len(walls)), 1),
            "sample_rate": self.results[0]["sample_rate"] if self.results else None,
            "measured_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "host": {"cpus": os.cpu_count()},
        }
        if extra:
            summary.update(extra)
        payload = {"summary": summary, "results": self.results}
        path = directory / "metrics.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"  -> {path.relative_to(ROOT)}")
        return path

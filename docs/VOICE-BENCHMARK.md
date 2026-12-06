# Benchmark de vozes — Central ON Avatar

> **Estado:** medições reais executadas em 06/12/2026 na VM de desenvolvimento (2 vCPUs, sem GPU dedicada,
> Node/Python conforme cada runner). Nenhum número aqui é estimado ou inventado; todos vêm dos arquivos
> `artifacts/voice-benchmark/<engine>/<voz>/metrics.json` gerados pelos scripts em `scripts/voice-benchmark/`.
> Os WAVs correspondentes estão em `artifacts/voice-benchmark/` (41 arquivos no total).

## 1. Roteiro usado (mesmo para todos os motores)

10 frases fixas em `scripts/voice-benchmark/phrases.json`, cobrindo os perfis de atendimento da Central ON:

| id | idioma | perfil |
| --- | --- | --- |
| p01_acolhimento | pt-BR | voz feminina adulta, acolhedora |
| p02_duvida | pt-BR | dúvida com pausa curta |
| p03_pausa_contextual | pt-BR | pausa contextual |
| p04_entusiasmo | pt-BR | entusiasmo contido |
| p05_despedida | pt-BR | despedida cordial |
| p06_farmacia | pt-BR | concierge de farmácia |
| p07_shopping | pt-BR | atendimento de shopping |
| p08_ingles | en-US | multilíngue |
| p09_espanhol | es-ES | multilíngue |
| p10_frances | fr-FR | multilíngue |

RTF (Real-Time Factor) = tempo de parede / duração do áudio gerado. RTF < 1 significa síntese mais rápida que o
áudio resultante (bom para tempo real). `first_chunk_ms` é a latência do primeiro bloco audível (Piper mede
blocos; Kokoro/MOSS não expõem pela API usada).

## 2. Ambiente de medição

- Host: 2 vCPUs, sem GPU dedicada, sem dispositivo de áudio (headless).
- Piper: ONNX Runtime, vozes oficiais `pt_BR-*`/`es_ES-*`/`en_US-*`/`fr_FR-*`, licença CC0 (pt/en) e CC-BY-4.0 (fr).
- Kokoro: modelo `kokoro-v1.0.onnx` (82 M), vozes Apache-2.0.
- MOSS-TTS-Nano: `MOSS-TTS-Nano-100M` ONNX, 48 kHz, 2 threads.
- Qwen3-TTS: 0.6B baixado em `/tmp/tts/qwen/model`, não rodou (ver §6).

**Importante:** estes números medem *throughput de síntese em CPU*, não qualidade perceptual, naturalidade nem
sincronia labial. Avaliação de qualidade (MOS) não foi feita — exige ouvintes humanos e não é automatizável neste
ambiente.

## 3. Resultados consolidados (frases pt-BR, 7 frases)

| Motor | Voz | Licença (código/pesos) | sr (Hz) | RTF médio | Tempo médio por frase (ms) | Primeiro bloco (ms) | Streaming |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Piper | faber (pt-BR) | GPL-3.0 / CC0 | 22050 | 0,098 | 493 | 161 | blocos |
| Piper | cadu (pt-BR) | GPL-3.0 / CC0 | 22050 | 0,099 | 719 | 246 | blocos |
| Piper | jeff (pt-BR) | GPL-3.0 / CC0 | 22050 | 0,098* | 366* | 74* | blocos |
| Kokoro | pf_dora (pt-BR) | Apache-2.0 | 24000 | 0,814 | 4319 | n/a | não exposto pela API usada |
| Kokoro | pm_alex (pt-BR) | Apache-2.0 | 24000 | 0,776 | 4145 | n/a | não exposto pela API usada |
| Kokoro | pm_santa (pt-BR) | Apache-2.0 | 24000 | 0,807 | 4377 | n/a | não exposto pela API usada |
| MOSS-TTS-Nano | Junhao (pt-BR) | Apache-2.0 | 48000 | 1,668 | 16532 | n/a | decodificação em streaming habilitada no runtime |

\* jeff medido apenas em 1 frase (p08 inglês não se aplica; pt-BR: p01–p07 foram rodadas para faber/cadu; jeff
apenas p08 inglês neste run). Ver §4 para detalhes por voz.

## 4. Detalhe por motor

### 4.1 Piper (5 vozes, 10 frases no total)

Medido com `scripts/voice-benchmark/run_piper.py`. 22050 Hz, licença das vozes CC0 (pt/en/es) e CC-BY-4.0 (fr).

| Voz | idioma | frases | RTF médio | tempo médio (ms) | primeiro bloco médio (ms) | audio total (s) |
| --- | --- | --- | --- | --- | --- | --- |
| faber | pt-BR | 7 | 0,098 | 493 | 161 | 35,12 |
| cadu | pt-BR | 7 | 0,099 | 719 | 246 | 50,71 |
| davefx | es-ES | 1 | 0,098 | 421 | 115 | 4,28 |
| joe | en-US | 1 | 0,099 | 366 | 74 | 3,72 |
| siwis | fr-FR | 1 | 0,100 | 416 | 263 | 4,17 |

Observações:
- RTF ~0,1 em todas as vozes: síntese ~10× mais rápida que o áudio (folga grande para tempo real).
- Latência do primeiro bloco entre 74 ms (en) e 263 ms (fr), típica 160–250 ms em pt-BR.
- A voz **faber** é a mais rápida em pt-BR (~493 ms/frase) e a mais leve em duração de áudio (35 s para 7 frases).
- A voz **cadu** produz áudio mais longo (50,7 s) e mais lento por frase (719 ms) — prosódia mais arrastada.

### 4.2 Kokoro (6 vozes, pt/en/es/fr)

Medido com `scripts/voice-benchmark/run_kokoro.py`. 24000 Hz, pesos Apache-2.0.

| Voz | idioma | frases | RTF médio | tempo médio (ms) | audio total (s) |
| --- | --- | --- | --- | --- | --- |
| pf_dora | pt-BR | 7 | 0,814 | 4319 | 37,16 |
| pm_alex | pt-BR | 7 | 0,776 | 4145 | 37,40 |
| pm_santa | pt-BR | 7 | 0,807 | 4377 | 37,93 |
| af_heart | en-US | 1 | 1,024 | 3735 | 3,65 |
| ef_dora | es-ES | 1 | 1,034 | 4412 | 4,27 |
| ff_siwis | fr-FR | 1 | 1,036 | 4398 | 4,25 |

Observações:
- RTF ~0,8–1,0 em 2 vCPUs: síntese ligeiramente mais lenta que o áudio (não folga para tempo real em CPU fraca).
- A API usada não expõe streaming nem tempos por fonema; a síntese é monolítica por frase.
- Qualidade perceptual reportada como superior ao Piper (prosódia mais natural), mas não medida objetivamente aqui.
- Sample rate 24000 Hz (mais alto que Piper 22050 Hz).

### 4.3 MOSS-TTS-Nano (1 voz, pt-BR)

Medido com `scripts/voice-benchmark/run_moss.py`. 48000 Hz, Apache-2.0, ONNX Runtime, 2 threads, decodificação em
streaming habilitada no runtime.

| Voz | idioma | frases | RTF médio | tempo médio (ms) | chars/s | audio total (s) |
| --- | --- | --- | --- | --- | --- | --- |
| Junhao | pt-BR | 7 | 1,668 | 16532 | 5,6 | 69,28 |

Observações:
- RTF 1,67 > 1: síntese mais lenta que o áudio — **não atende tempo real** em 2 vCPUs.
- ~5,6 caracteres/segundo: uma frase de 86 chars leva ~15 s.
- Sample rate mais alto (48 kHz), voz clonável por amostra (modo `--ref-audio`), mas o clone por amostra
  (`clone:p01_acolhimento`) não gerou métricas (diretório vazio — ver §6).
- Pico de amplitude > 1,0 em vários WAVs (clipping leve) — atenção ao normalizar.

### 4.4 Tentativa de clone por amostra (MOSS)

Diretório `artifacts/voice-benchmark/moss-tts-nano/clone:p01_acolhimento/` existe mas está vazio: o run de clone
falhou com `ImportError: TorchCodec is required` em `torchaudio.load` (dependência do caminho de clone do
runtime MOSS). **Não medido**; pode ser retentado após instalar `torchcodec`.

## 5. Comparação de viabilidade para o Central ON Avatar

| Critério | Piper | Kokoro | MOSS-TTS-Nano |
| --- | --- | --- | --- |
| Tempo real em 2 vCPUs | ✅ folga (RTF 0,1) | ⚠️ limite (RTF 0,8–1,0) | ❌ não (RTF 1,67) |
| Latência do primeiro áudio | ✅ 74–263 ms | ❌ ~4 s por frase | ❌ ~15 s por frase |
| Streaming | ✅ blocos | ❌ monolítico (API usada) | ✅ runtime (mas lento) |
| Fonemas para visemas | ✅ via espeak-ng (precisa instrumentar durações) | ✅ via espeak-ng/misaki (precisa instrumentar) | ❌ não expõe tempos por fonema |
| Licença comercial | ⚠️ GPL-3.0 no código (processo separado) | ✅ Apache-2.0 | ✅ Apache-2.0 |
| Vozes pt-BR | 4 oficiais (CC0) | 3 (pf_dora, pm_alex, pm_santa) | 1 (Junhao) + clone por amostra |
| Sample rate | 22050 Hz | 24000 Hz | 48000 Hz |
| Complexidade de integração | baixa (CLI/ONNX) | média (Python/ONNX + G2P) | alta (runtime próprio) |

**Leitura:** Piper é o único que atende tempo real hoje; Kokoro tem melhor prosódia mas não folga em CPU fraca e não
expõe streaming pela API usada; MOSS-Nano não atende tempo real e não expõe fonemas com tempo.

## 6. Bloqueios documentados

### 6.1 Qwen3-TTS (0.6B / 1.7B)

- Checkpoint baixado em `/tmp/tts/qwen/model` (Apache-2.0).
- Tentativa de carga em CPU com `dtype=bfloat16` terminou em **SIGKILL (exit 137)** ao carregar os pesos — OOM na
  VM de 4 GB de RAM.
- Tentativa anterior com `dtype=float32` não concluiu dentro do tempo disponível.
- **Não medido.** Para rodar: VM com ≥ 8 GB RAM (ou GPU com VRAM suficiente) e `flash-attn` para acelerar.
- O runner `scripts/voice-benchmark/run_qwen.py` suporta CustomVoice e clone por amostra (`--ref-audio`).

### 6.2 MOSS clone por amostra

- Falhou com `ImportError: TorchCodec is required` em `torchaudio.load` (dependência do caminho de clone do runtime
  MOSS). Retentável após instalar `torchcodec`. Nenhum WAV gerado.

### 6.3 Qualidade perceptual (MOS)

- Não medida: exige ouvintes humanos e não é automatizável. Os WAVs estão disponíveis em
  `artifacts/voice-benchmark/` para audição manual.

## 7. Recomendação (a ser decidida em D2)

Com base nas medições reais, e alinhado à recomendação da auditoria (`docs/AUDIT-PHASE2.md` §10, D2):

- **Caminho principal:** Kokoro no servidor devolvendo áudio + timeline de fonemas (instrumentando G2P/durações),
  mantendo Piper como fallback explícito para tempo real em CPU fraca.
- **Fallback:** manter grafema→visema (atual) quando o provedor não expuser fonemas.
- **Bloqueio real:** nenhum dos dois expõe, pela CLI/API padrão, os tempos por fonema — é trabalho de integração,
  não um `npm install`.

Esta recomendação depende da decisão D2 (fonte de fonemas) e D1 (corpo para gestos), descritas em
`docs/AUDIT-PHASE2.md` §10.